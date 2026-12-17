//! The shared state of the `--core` server and its three locks (HANDOFF-rust-plan.md 12.7.1-12.7.3).
//!
//! Lock order, and nothing else keeps this deadlock free: `user_lock` -> `core` -> `db_save`.
//! Never take a user lock while holding `core`, never take `core` while holding `db_save`. Every
//! lock is a `std::sync::Mutex` and none is held across an `.await`; whoever holds `user_lock` or
//! `db_save` runs inside `spawn_blocking`. A poisoned mutex is a bug that must not leave a server that
//! answers 500 forever: `lock` aborts the process, and the supervisor restarts it.
use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde_json::Value;

use crate::{durable, env};

/// One per process, held as `Arc<Shared>` by every handler.
pub struct Shared {
    pub cfg: env::Config,
    /// Node's `db` and every in-memory map that changes with it.
    pub core: Mutex<Core>,
    user_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    /// The last save sequence written to db.json (12.7.3).
    db_save: Mutex<u64>,
    /// `secret` and `vapid.json`, read once at boot (`booted`).
    pub files: crate::boot_files::Files,
    /// audit.log and its counters: a leaf lock, see 12.7.2.
    pub audit: crate::audit::Audit,
    /// The health route's writable probe and when it was taken (server.js `dataProbe`).
    pub health_probe: Mutex<Option<(std::time::Instant, bool)>>,
}

pub struct Core {
    /// db.json as read by `jsjson::parse`; unknown fields round-trip.
    pub db: Value,
    /// Bumped under the `core` lock by every mutation that saves.
    save_seq: u64,
    // One field per later module; the WP that owns the module fills its `Mem` and never edits this file.
    pub challenges: crate::challenges::Mem,
    pub limits: crate::rate_limit::Mem,
    pub pairing: crate::pairing::Mem,
    pub watch: crate::watch_relay::Mem,
    pub device_links: crate::device_link::Mem,
    pub presence: crate::ticks::Mem,
    pub oauth: crate::oauth::Mem,
}

#[derive(Debug)]
pub struct SaveError(pub std::io::Error);

/// Every lock in core mode is taken through this. A poisoned mutex means a panic left shared state
/// half changed: carrying on would 500 every request from now on, so log it and abort.
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|_| {
        eprintln!("mg-api: core lock poisoned");
        std::process::abort()
    })
}

/// A profile's lock (`Shared::user_lock`), taken with poison recovery. It guards `()`: the files it
/// serialises are replaced by an atomic rename, so a panic while it was held (in `with_state`'s `f`)
/// left no half-changed shared state, only a failed request. Aborting there would let one bad document
/// restart the server again and again. `core` and `db_save` guard data and keep the abort of `lock`.
pub fn user_guard(m: &Mutex<()>) -> MutexGuard<'_, ()> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl std::fmt::Display for SaveError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        self.0.fmt(f)
    }
}

impl Core {
    fn new() -> Core {
        Core {
            db: Value::Object(Default::default()),
            save_seq: 0,
            challenges: Default::default(),
            limits: Default::default(),
            pairing: Default::default(),
            watch: Default::default(),
            device_links: Default::default(),
            presence: Default::default(),
            oauth: Default::default(),
        }
    }
}

/// server.js `stateFile` / media.js `safe`: the uid with everything outside `[A-Za-z0-9_-]` dropped.
/// `None` for an empty result (media.js throws).
pub fn safe_key(uid: &str) -> Option<String> {
    let k: String = uid.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-').collect();
    (!k.is_empty()).then_some(k)
}

impl Shared {
    pub fn new(cfg: env::Config) -> Arc<Shared> {
        Shared::booted(cfg, Default::default())
    }

    /// The server's `Shared`, with the boot files `boot_files::init` read.
    pub fn booted(cfg: env::Config, files: crate::boot_files::Files) -> Arc<Shared> {
        let audit = crate::audit::Audit::new(&cfg.data, crate::audit::Settings::from_env());
        Arc::new(Shared { cfg, core: Mutex::new(Core::new()), user_locks: Mutex::new(HashMap::new()), db_save: Mutex::new(0), files, audit, health_probe: Mutex::new(None) })
    }

    /// The lock of one profile's files (`state-<key>.json`, `uploads/<key>/`, `watch-<key>.json`).
    /// Two uids that sanitise to the same key share one lock. An empty key is refused (panics, which
    /// the catch-all turns into a 500). shortcut: one `Arc<Mutex<()>>` per profile ever seen, about
    /// 100 bytes each and never removed; upgrade if an instance ever has millions.
    pub fn user_lock(&self, key: &str) -> Arc<Mutex<()>> {
        let key = safe_key(key).expect("user_lock: an empty key");
        lock(&self.user_locks).entry(key).or_default().clone()
    }

    /// In-memory change with no save (Node code paths that never call saveDb).
    pub fn with_core<R>(&self, f: impl FnOnce(&mut Core) -> R) -> R {
        f(&mut lock(&self.core))
    }

    /// Node's "change db, then saveDb()". Returns after db.json is durable (or the save failed).
    pub async fn mutate<R: Send + 'static>(
        self: &Arc<Self>,
        f: impl FnOnce(&mut Core) -> R + Send + 'static,
    ) -> (R, Result<(), SaveError>) {
        let sh = self.clone();
        tokio::task::spawn_blocking(move || sh.mutate_blocking(f)).await.expect("the mutate task panicked")
    }

    fn mutate_blocking<R>(&self, f: impl FnOnce(&mut Core) -> R) -> (R, Result<(), SaveError>) {
        // 1. the change and its snapshot under one `core` lock: snapshot n holds every change up to n
        let (r, seq, text) = {
            let mut c = lock(&self.core);
            let r = f(&mut c);
            c.save_seq += 1;
            (r, c.save_seq, jsjson::to_pretty(&c.db))
        };
        // 2. and 3. in order, older snapshots skipped
        (r, self.save_snapshot(seq, &text))
    }

    /// Step 2 of 12.7.3. `last` moves only after a successful write, under `db_save`, so "skip"
    /// means a newer snapshot that already holds this change is on disk.
    fn save_snapshot(&self, seq: u64, text: &[u8]) -> Result<(), SaveError> {
        let mut last = lock(&self.db_save);
        if seq <= *last {
            return Ok(());
        }
        let file = self.cfg.data.join("db.json");
        durable::write(&file, text, Some(0o600)).map_err(SaveError)?;
        if let Err(e) = durable::write(&self.cfg.data.join("db.json.bak"), text, Some(0o600)) {
            eprintln!("db.json.bak could not be written {e}");
        }
        *last = seq;
        Ok(())
    }
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // tests read the files they made
mod tests {
    use super::*;
    use crate::durable::test_util::scratch;
    use serde_json::json;

    #[test]
    fn two_uids_with_one_key_share_one_lock() {
        let sh = Shared::new(env::Config::for_data(&scratch("lock")));
        let a = sh.user_lock(&safe_key("u/1").unwrap());
        let b = sh.user_lock("u1");
        let c = sh.user_lock("../u1");
        let other = sh.user_lock("u2");
        assert!(Arc::ptr_eq(&a, &b) && Arc::ptr_eq(&b, &c));
        assert!(!Arc::ptr_eq(&a, &other));
        assert_eq!(safe_key("a b/é-1_"), Some("ab-1_".into()));
        assert_eq!(safe_key("../"), None);
    }

    fn users(db: &Value) -> usize {
        db["users"].as_object().map_or(0, |m| m.len())
    }

    #[test]
    fn sixty_four_threads_each_add_a_user_and_none_is_lost() {
        let d = scratch("mutate");
        let sh = Shared::new(env::Config::for_data(&d));
        sh.with_core(|c| c.db = json!({"users": {}}));
        let stop = Arc::new(std::sync::atomic::AtomicBool::new(false));
        // a checker reads db.json during the run: it never gets smaller (an older snapshot never lands over a newer one)
        let checker = {
            let (stop, file) = (stop.clone(), d.join("db.json"));
            std::thread::spawn(move || {
                let mut biggest = 0;
                while !stop.load(std::sync::atomic::Ordering::Relaxed) {
                    if let Ok(b) = std::fs::read(&file) {
                        assert!(b.len() >= biggest, "db.json shrank: {} after {biggest}", b.len());
                        biggest = b.len();
                        // and it always parses whole
                        jsjson::parse(&b, 100).expect("db.json read torn");
                    }
                }
            })
        };
        let workers: Vec<_> = (0..64)
            .map(|i| {
                let sh = sh.clone();
                std::thread::spawn(move || {
                    let (_, saved) = sh.mutate_blocking(move |c| {
                        c.db["users"][format!("u{i}")] = json!({"name": format!("user {i}")});
                    });
                    saved.unwrap();
                })
            })
            .collect();
        for w in workers {
            w.join().unwrap();
        }
        stop.store(true, std::sync::atomic::Ordering::Relaxed);
        checker.join().unwrap();
        let on_disk = jsjson::parse(&std::fs::read(d.join("db.json")).unwrap(), 100).unwrap();
        assert_eq!(users(&on_disk), 64);
        assert_eq!(std::fs::read(d.join("db.json")).unwrap(), std::fs::read(d.join("db.json.bak")).unwrap());
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn an_older_snapshot_is_skipped_once_a_newer_one_is_on_disk() {
        let d = scratch("skip");
        let sh = Shared::new(env::Config::for_data(&d));
        sh.save_snapshot(2, b"newer").unwrap();
        sh.save_snapshot(1, b"older").unwrap();
        assert_eq!(std::fs::read(d.join("db.json")).unwrap(), b"newer");
        sh.save_snapshot(3, b"newest").unwrap();
        assert_eq!(std::fs::read(d.join("db.json")).unwrap(), b"newest");
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn a_failed_save_keeps_the_change_and_the_next_save_carries_it() {
        let d = scratch("failed");
        let sh = Shared::new(env::Config::for_data(&d));
        // an injected failure: db.json is a directory, so the rename cannot replace it
        std::fs::create_dir(d.join("db.json")).unwrap();
        let (_, first) = sh.mutate_blocking(|c| c.db = json!({"a": 1}));
        assert!(first.is_err());
        assert_eq!(*lock(&sh.db_save), 0, "a failed save must not move `last`");
        std::fs::remove_dir(d.join("db.json")).unwrap();
        let (_, second) = sh.mutate_blocking(|c| c.db["b"] = json!(2));
        second.unwrap();
        let on_disk = jsjson::parse(&std::fs::read(d.join("db.json")).unwrap(), 10).unwrap();
        assert_eq!(on_disk, json!({"a": 1, "b": 2}), "the failed change stayed in memory and is written now");
        std::fs::remove_dir_all(d).unwrap();
    }
}
