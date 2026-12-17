//! `{rev, wid}` of a profile's `state-<uid>.json`, as `GET /api/data/rev` answers it. The state is
//! parsed once per change of the file (stamp: inode, mtime, size) and only the finished response
//! body is cached, so a poll on an unchanged multi-megabyte document is one stat.
use std::collections::HashMap;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde_json::{Map, Value};

use crate::db_mirror::{FILE_DEPTH, Stamp, read_stamped, stamp, truthy};

/// As many profiles as Node's own stat cache holds.
const MAX: usize = 64;

/// uid -> the stamp the file had when its `{rev, wid}` body was made, and that body.
type Cache = Mutex<HashMap<String, (Stamp, Arc<[u8]>)>>;

pub struct States {
    dir: PathBuf,
    cache: Cache,
}

/// server.js `stateFile`: the uid with everything outside [a-zA-Z0-9_-] dropped.
fn file_name(uid: &str) -> String {
    let clean: String = uid.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-').collect();
    format!("state-{clean}.json")
}

/// `JSON.stringify({ rev: doc?._rev || 0, ...(doc?._wid ? { wid: doc._wid } : {}) })`.
pub fn rev_body(doc: &Value) -> Vec<u8> {
    let get = |k: &str| doc.as_object().and_then(|m| m.get(k)).filter(|v| truthy(v));
    let mut out = Map::new();
    out.insert("rev".into(), get("_rev").cloned().unwrap_or(Value::from(0)));
    if let Some(w) = get("_wid") {
        out.insert("wid".into(), w.clone());
    }
    jsjson::to_compact(&Value::Object(out))
}

/// The process-wide cache of a data dir, so `state::with_state` can evict what it wrote. One per
/// dir (the server has one; tests make several), each built on first use and kept for the process.
pub fn states(data: &Path) -> &'static States {
    static S: std::sync::OnceLock<Mutex<HashMap<PathBuf, &'static States>>> = std::sync::OnceLock::new();
    let mut m = S.get_or_init(Default::default).lock().unwrap();
    m.entry(data.to_path_buf()).or_insert_with(|| Box::leak(Box::new(States::new(data))))
}

impl States {
    /// Drop a profile's entry: a write of this server must never be answered from before it
    /// (without inodes, e.g. on Windows, two equal-size writes in one mtime tick share a stamp).
    pub fn evict(&self, uid: &str) {
        self.cache.lock().unwrap().remove(uid);
    }

    pub fn new(data: &Path) -> States {
        States { dir: data.to_path_buf(), cache: Mutex::new(HashMap::new()) }
    }

    /// The response body, or `Err` for anything Node should decide (unreadable, unparseable, too deep).
    pub fn rev(&self, uid: &str) -> Result<Arc<[u8]>, String> {
        let name = file_name(uid);
        let path = self.dir.join(&name);
        let now = match std::fs::metadata(&path) {
            Ok(m) => stamp(&m).map_err(|e| format!("{name}: {e}"))?,
            // readStateCached: no file is a profile with no state yet
            Err(e) if e.kind() == ErrorKind::NotFound => {
                self.cache.lock().unwrap().remove(uid);
                return Ok(rev_body(&Value::Null).into());
            }
            Err(e) => return Err(format!("{name}: {e}")),
        };
        if let Some((st, body)) = self.cache.lock().unwrap().get(uid)
            && *st == now
            && st.settled()
        {
            return Ok(body.clone());
        }
        let (bytes, st) = read_stamped(&path).map_err(|e| format!("{name}: {e}"))?;
        let doc = jsjson::parse(&bytes, FILE_DEPTH).map_err(|e| format!("{name}: {e:?}"))?;
        let body: Arc<[u8]> = rev_body(&doc).into();
        let mut c = self.cache.lock().unwrap();
        if c.len() >= MAX && !c.contains_key(uid) {
            // shortcut: arbitrary eviction, not LRU; at most 64 profiles are polled at once, only a bigger instance feels it
            if let Some(k) = c.keys().next().cloned() {
                c.remove(&k);
            }
        }
        c.insert(uid.to_owned(), (st, body.clone()));
        Ok(body)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn body(s: &str) -> String {
        String::from_utf8(rev_body(&jsjson::parse(s.as_bytes(), 100).unwrap())).unwrap()
    }

    #[test]
    fn matches_the_js_expression() {
        assert_eq!(body(r#"{"_rev":7,"_wid":"ab","x":1}"#), r#"{"rev":7,"wid":"ab"}"#);
        assert_eq!(body(r#"{"_wid":"ab"}"#), r#"{"rev":0,"wid":"ab"}"#);
        assert_eq!(body(r#"{"_rev":0,"_wid":""}"#), r#"{"rev":0}"#);
        assert_eq!(body(r#"{"_rev":null,"_wid":false}"#), r#"{"rev":0}"#);
        assert_eq!(body(r#"{"_rev":"5","_wid":["a"]}"#), r#"{"rev":"5","wid":["a"]}"#);
        assert_eq!(body(r#"{"_rev":1.5e0,"_wid":{"b":1,"1":2}}"#), r#"{"rev":1.5,"wid":{"1":2,"b":1}}"#);
        for s in ["null", "[1]", "5", "\"x\"", "true"] {
            assert_eq!(body(s), r#"{"rev":0}"#, "{s}");
        }
    }

    #[test]
    fn evict_makes_the_next_read_see_an_equal_size_rewrite() {
        let d = crate::durable::test_util::scratch("evict");
        let st = States::new(&d);
        let f = d.join("state-u1.json");
        crate::durable::write(&f, br#"{"_rev":1}"#, None).unwrap();
        assert_eq!(&*st.rev("u1").unwrap(), br#"{"rev":1}"#);
        crate::durable::write(&f, br#"{"_rev":2}"#, None).unwrap();
        st.evict("u1");
        assert_eq!(&*st.rev("u1").unwrap(), br#"{"rev":2}"#);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn each_data_dir_has_its_own_cache() {
        let (a, b) = (crate::durable::test_util::scratch("sta"), crate::durable::test_util::scratch("stb"));
        assert!(std::ptr::eq(states(&a), states(&a)));
        assert!(!std::ptr::eq(states(&a), states(&b)));
        crate::durable::write(&b.join("state-u1.json"), br#"{"_rev":4}"#, None).unwrap();
        assert_eq!(&*states(&b).rev("u1").unwrap(), br#"{"rev":4}"#);
        assert_eq!(&*states(&a).rev("u1").unwrap(), br#"{"rev":0}"#);
        std::fs::remove_dir_all(a).unwrap();
        std::fs::remove_dir_all(b).unwrap();
    }

    #[test]
    fn uid_is_sanitised_like_server_js() {
        assert_eq!(file_name("u_1-A"), "state-u_1-A.json");
        assert_eq!(file_name("../x"), "state-x.json");
    }
}
