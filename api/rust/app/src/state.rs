//! `state-<uid>.json` read-change-write under the profile's lock (HANDOFF-rust-plan.md 12.7.4, R1).
//! Node does this in one synchronous stretch; here it is one `spawn_blocking` holding `user_lock`,
//! so two writers on one profile never interleave and the answer is built after the durable write.
use std::io::ErrorKind;
use std::sync::Arc;

use serde_json::Value;

use crate::body::HttpError;
use crate::core::{Shared, lock, safe_key, user_guard};
use crate::db_mirror::FILE_DEPTH;
use crate::durable;

/// What `f` decides: store this document and answer `T`, or leave the file alone and answer `T`
/// (a 409 body, a no-op).
pub enum Step<T> {
    Write(Value, T),
    Keep(T),
}

/// server.js `readStateStrict`: no file is `None`, anything else that cannot be read is 503.
fn read_strict(sh: &Shared, key: &str, uid: &str) -> Result<Option<Value>, HttpError> {
    let unreadable = || {
        eprintln!("state file unreadable for {uid}");
        HttpError::new(503, "state unreadable")
    };
    match std::fs::read(sh.cfg.data.join(format!("state-{key}.json"))) {
        Ok(bytes) => jsjson::parse(&bytes, FILE_DEPTH).map(Some).map_err(|_| unreadable()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(unreadable()),
    }
}

/// Is `uid` still a user who is allowed in, at the `sv` the session carried? server.js's
/// `readSession(req) !== user` after the body upload (a disabled user counts as gone).
fn still_signed_in(sh: &Shared, uid: &str, sv: Option<u64>) -> bool {
    let c = lock(&sh.core);
    let Some(u) = c.db.get("users").and_then(Value::as_array).and_then(|us| us.iter().find(|u| u.get("id").and_then(Value::as_str) == Some(uid))) else {
        return false;
    };
    let disabled = u.get("disabled").is_some_and(|d| !matches!(d, Value::Null | Value::Bool(false)) && d.as_f64() != Some(0.0) && d.as_str() != Some(""));
    // server.js `sessionVersion` = `user.sv || 0`, compared with `===` to the integer the token carried:
    // a falsy stored value is 0, a number is itself, anything else (string, true, object) matches no token.
    let stored = match u.get("sv") {
        None | Some(Value::Null | Value::Bool(false)) => 0.0,
        Some(Value::String(s)) if s.is_empty() => 0.0,
        Some(Value::Number(n)) => n.as_f64().filter(|f| *f != 0.0).unwrap_or(0.0),
        Some(_) => f64::NAN,
    };
    !disabled && sv.is_none_or(|s| s as f64 == stored)
}

/// Lock the profile, check the session is still live, read the stored document (`None` = none yet),
/// run `f` on it, and on `Write` store the result durably before returning. `f` is pure: no IO, no locks.
pub async fn with_state<T: Send + 'static>(
    sh: &Arc<Shared>,
    uid: &str,
    sv: Option<u64>,
    f: impl FnOnce(Option<Value>) -> Result<Step<T>, HttpError> + Send + 'static,
) -> Result<T, HttpError> {
    let (sh, uid) = (sh.clone(), uid.to_owned());
    tokio::task::spawn_blocking(move || with_state_blocking(&sh, &uid, sv, f)).await.expect("the with_state task panicked")
}

fn with_state_blocking<T>(
    sh: &Shared,
    uid: &str,
    sv: Option<u64>,
    f: impl FnOnce(Option<Value>) -> Result<Step<T>, HttpError>,
) -> Result<T, HttpError> {
    let key = safe_key(uid).ok_or_else(|| HttpError::new(401, "not signed in"))?;
    let lk = sh.user_lock(&key);
    let _g = user_guard(&lk);
    if !sh.cfg.test_commit_delay.is_zero() {
        std::thread::sleep(sh.cfg.test_commit_delay);
    }
    if !still_signed_in(sh, uid, sv) {
        return Err(HttpError::new(401, "not signed in"));
    }
    match f(read_strict(sh, &key, uid)?)? {
        Step::Keep(out) => Ok(out),
        Step::Write(doc, out) => {
            let file = sh.cfg.data.join(format!("state-{key}.json"));
            durable::write(&file, &jsjson::to_compact(&doc), None).map_err(|e| {
                eprintln!("state write failed for {uid}: {e}");
                HttpError::new(500, "internal error")
            })?;
            // after the write, inside the lock: no `/api/data/rev` may answer from before it
            crate::state_read::states(&sh.cfg.data).evict(uid);
            // Depth: bodies are parsed to at most 4096 levels and files to 8192, so `to_compact` never sees
            // more; Node's RangeError "too deep" answer has no threshold to port.
            // the `.gc.json` marks follow the write (12.7.5): inside this lock, best effort
            crate::media_marks::note(sh, &key, &doc);
            Ok(out)
        }
    }
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // tests read the files they made
mod tests {
    use super::*;
    use crate::durable::test_util::scratch;
    use crate::env;
    use serde_json::json;

    fn shared(name: &str) -> (Arc<Shared>, std::path::PathBuf) {
        let d = scratch(name);
        let sh = Shared::new(env::Config::for_data(&d));
        sh.with_core(|c| c.db = json!({"users": [{"id": "u1", "sv": 2}, {"id": "off", "disabled": true}]}));
        (sh, d)
    }

    #[test]
    fn thirty_two_threads_each_add_one_and_none_is_lost() {
        let (sh, d) = shared("ws-race");
        let hs: Vec<_> = (0..32)
            .map(|i| {
                let sh = sh.clone();
                std::thread::spawn(move || {
                    with_state_blocking(&sh, "u1", Some(2), move |cur| {
                        let mut doc = cur.unwrap_or(json!({"n": []}));
                        doc["n"].as_array_mut().unwrap().push(json!(i));
                        Ok(Step::Write(doc, ()))
                    })
                    .unwrap()
                })
            })
            .collect();
        for h in hs {
            h.join().unwrap();
        }
        let doc = jsjson::parse(&std::fs::read(d.join("state-u1.json")).unwrap(), 100).unwrap();
        assert_eq!(doc["n"].as_array().unwrap().len(), 32);
        std::fs::remove_dir_all(d).unwrap();
    }

    /// The route's path: the handler runs in its own task (core_dispatch), so the panic is that task's
    /// 500 and the process carries on; the poisoned profile lock does not refuse the next request.
    #[tokio::test]
    async fn a_panic_in_f_does_not_lock_the_profile_out() {
        let (sh, d) = shared("ws-poison");
        let sh2 = sh.clone();
        let r = tokio::spawn(async move { with_state(&sh2, "u1", Some(2), |_| -> Result<Step<()>, HttpError> { panic!("a bad document") }).await }).await;
        assert!(r.is_err_and(|e| e.is_panic()), "the panic stayed in its task");
        assert!(sh.user_lock("u1").is_poisoned());
        with_state(&sh, "u1", Some(2), |_| Ok(Step::Write(json!({"ok": 1}), ()))).await.unwrap();
        assert_eq!(std::fs::read(d.join("state-u1.json")).unwrap(), br#"{"ok":1}"#);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn cut_emoji_round_trips_byte_for_byte() {
        let (sh, d) = shared("ws-emoji");
        let raw = br#"{"a":"\ud83d","b":"x\ude00y","c":"\ud83d\ude00"}"#;
        let want = "{\"a\":\"\\ud83d\",\"b\":\"x\\ude00y\",\"c\":\"\u{1F600}\"}".as_bytes();
        let doc = jsjson::parse(raw, 100).unwrap();
        with_state_blocking(&sh, "u1", None, |_| Ok(Step::Write(doc, ()))).unwrap();
        assert_eq!(std::fs::read(d.join("state-u1.json")).unwrap(), want);
        let back = with_state_blocking(&sh, "u1", None, |cur| Ok(Step::Keep(cur.unwrap()))).unwrap();
        assert_eq!(jsjson::to_compact(&back), want);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn missing_is_none_unreadable_is_503_and_keep_writes_nothing() {
        let (sh, d) = shared("ws-strict");
        assert!(with_state_blocking(&sh, "u1", None, |cur| Ok(Step::Keep(cur.is_none()))).unwrap());
        assert!(!d.join("state-u1.json").exists());
        std::fs::write(d.join("state-u1.json"), b"{not json").unwrap();
        let e = with_state_blocking(&sh, "u1", None, |_| Ok(Step::Keep(()))).unwrap_err();
        assert!(matches!(e, HttpError::Status(s, m) if s == 503 && m == "state unreadable"));
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn stored_sv_is_read_like_server_js() {
        let (sh, d) = shared("ws-sv");
        let cases = [
            (json!({"id": "a"}), 0, true),
            (json!({"id": "a", "sv": null}), 0, true),
            (json!({"id": "a", "sv": 0}), 0, true),
            (json!({"id": "a", "sv": 1.5}), 1, false),
            (json!({"id": "a", "sv": "2"}), 2, false),
            (json!({"id": "a", "sv": true}), 1, false),
            (json!({"id": "a", "sv": 3}), 3, true),
        ];
        for (user, claimed, ok) in cases {
            sh.with_core(|c| c.db = json!({"users": [user.clone()]}));
            assert_eq!(still_signed_in(&sh, "a", Some(claimed)), ok, "{user} vs {claimed}");
        }
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn a_gone_disabled_or_new_sv_user_is_401_and_nothing_is_written() {
        let (sh, d) = shared("ws-401");
        for (uid, sv) in [("nobody", None), ("off", None), ("u1", Some(1))] {
            let e = with_state_blocking(&sh, uid, sv, |_| Ok(Step::Write(json!({}), ()))).unwrap_err();
            assert!(matches!(e, HttpError::Status(s, m) if s == 401 && m == "not signed in"), "{uid}");
        }
        assert!(std::fs::read_dir(&d).unwrap().next().is_none());
        std::fs::remove_dir_all(d).unwrap();
    }
}
