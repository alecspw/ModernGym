//! A read-only mirror of DATA_DIR/db.json (the users, as the session check needs them), kept
//! fresh by the file's identity: inode, mtime and size. Rust never writes in DATA_DIR. Any read
//! trouble is an `Err`, and the caller then proxies the request to Node.
use std::fs::{self, File, Metadata};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use serde_json::Value;

use crate::jsjson;

/// Node's own caps for JSON files (plan 9a): depth 8192.
pub const FILE_DEPTH: usize = 8192;
/// A file modified less than this ago may still be written to within the same mtime tick, so
/// what was read of it is never trusted from the cache (the "racy" window). 2 s: FAT's tick.
const RACY: Duration = Duration::from_secs(2);

#[derive(Clone, Copy, Debug)]
pub struct Stamp {
    ino: u64,
    mtime: SystemTime,
    size: u64,
    /// Whether the mtime was already older than RACY when this stamp was taken. Judged then, not
    /// at lookup: content read inside the window can share its stamp with a later write (same
    /// tick, same size, e.g. `"sv": 1` -> `"sv": 2`), and must never become trusted with age.
    settled: bool,
}

/// Same file identity; `settled` is not part of it.
impl PartialEq for Stamp {
    fn eq(&self, o: &Stamp) -> bool {
        (self.ino, self.mtime, self.size) == (o.ino, o.mtime, o.size)
    }
}

pub fn stamp(m: &Metadata) -> std::io::Result<Stamp> {
    #[cfg(unix)]
    let ino = std::os::unix::fs::MetadataExt::ino(m);
    #[cfg(not(unix))]
    let ino = 0; // shortcut: no file index on stable Windows Rust; mtime+size+racy window carry it
    Ok(Stamp::new(ino, m.modified()?, m.len()))
}

impl Stamp {
    fn new(ino: u64, mtime: SystemTime, size: u64) -> Stamp {
        let settled = SystemTime::now().duration_since(mtime).is_ok_and(|age| age > RACY);
        Stamp { ino, mtime, size, settled }
    }
    /// Was old enough when taken that an equal stamp later means equal content.
    pub fn settled(&self) -> bool {
        self.settled
    }
}

/// Opens `path`, returns the bytes and the stamp of that very handle.
pub fn read_stamped(path: &Path) -> std::io::Result<(Vec<u8>, Stamp)> {
    let mut f = File::open(path)?;
    let st = stamp(&f.metadata()?)?;
    let mut buf = Vec::with_capacity(st.size as usize);
    f.read_to_end(&mut buf)?;
    Ok((buf, st))
}

/// What the session check needs of one `db.users` entry.
#[derive(Debug, Clone)]
pub struct User {
    pub id: String,
    pub disabled: bool,
    /// `user.sv || 0`; NaN when it is something a number never equals (a string, `true`).
    pub sv: f64,
}

pub fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

/// `db.users` in file order; `Find` is `users.find(u => u.id === uid)`.
pub struct Users(Vec<User>);
impl Users {
    pub fn find(&self, uid: &str) -> Option<&User> {
        self.0.iter().find(|u| u.id == uid)
    }
    fn parse(bytes: &[u8]) -> Result<Users, String> {
        let v = jsjson::parse(bytes, FILE_DEPTH).map_err(|e| format!("db.json: {e:?}"))?;
        let Some(Value::Array(users)) = v.get("users") else { return Err("db.json: no users array".into()) };
        let mut out = Vec::with_capacity(users.len());
        for u in users {
            let Value::Object(u) = u else { return Err("db.json: a user that is not an object".into()) };
            // a non-string id never equals a token's uid string
            let id = u.get("id").and_then(Value::as_str).map(str::to_owned).unwrap_or_default();
            let sv = match u.get("sv") {
                None | Some(Value::Null | Value::Bool(false)) => 0.0,
                Some(Value::Number(n)) => n.as_f64().filter(|f| *f != 0.0).unwrap_or(0.0),
                Some(Value::String(s)) if s.is_empty() => 0.0,
                Some(_) => f64::NAN,
            };
            out.push(User { id, disabled: u.get("disabled").is_some_and(truthy), sv });
        }
        Ok(Users(out))
    }
}

pub struct Mirror {
    file: PathBuf,
    cache: Mutex<Option<(Stamp, Arc<Users>)>>,
}

impl Mirror {
    pub fn new(data: &Path) -> Mirror {
        Mirror { file: data.join("db.json"), cache: Mutex::new(None) }
    }

    pub fn users(&self) -> Result<Arc<Users>, String> {
        let io = |e: std::io::Error| format!("db.json: {e}");
        let now = stamp(&fs::metadata(&self.file).map_err(io)?).map_err(io)?;
        if let Some((st, u)) = &*self.cache.lock().unwrap()
            && *st == now
            && st.settled()
        {
            return Ok(u.clone());
        }
        let (bytes, st) = read_stamped(&self.file).map_err(io)?;
        let users = Arc::new(Users::parse(&bytes)?);
        *self.cache.lock().unwrap() = Some((st, users.clone()));
        Ok(users)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stamp_taken_inside_the_racy_window_is_never_trusted() {
        let now = SystemTime::now();
        let fresh = Stamp::new(1, now, 10);
        assert!(!fresh.settled());
        // the same file seen again later still compares equal, and the cached one stays untrusted
        let later = Stamp { settled: true, ..fresh };
        assert!(fresh == later && !fresh.settled());
        assert!(Stamp::new(1, now - Duration::from_secs(5), 10).settled());
        assert!(!Stamp::new(1, now + Duration::from_secs(5), 10).settled()); // mtime in the future
    }

    #[test]
    fn users_as_the_session_check_reads_them() {
        let db = br#"{"users":[{"id":"a","sv":2},{"id":"b","disabled":1},{"id":"a","sv":9},{"id":"c","sv":"x"},{"id":"d","sv":null,"disabled":""}]}"#;
        let u = Users::parse(db).unwrap();
        assert_eq!(u.find("a").unwrap().sv, 2.0); // first match wins
        assert!(u.find("b").unwrap().disabled);
        assert!(u.find("c").unwrap().sv.is_nan());
        let d = u.find("d").unwrap();
        assert!(!d.disabled && d.sv == 0.0);
        assert!(u.find("zz").is_none());
        assert!(Users::parse(b"{}").is_err() && Users::parse(b"[1]").is_err() && Users::parse(b"{\"users\":[1]}").is_err());
    }
}
