//! db.json: server.js `loadDb`, the defaults after it, the oversized-subscription boot migration and
//! its boot save (HANDOFF-rust-plan.md 12.4 C2). Saving in steady state is `Shared::mutate` (core.rs).
//! The typed accessors are plain functions over the `Value`: db.json is written whole, and a typed
//! model would drop or reorder fields Node knows and Rust does not.
use std::path::Path;
use std::sync::Arc;

use serde_json::{Map, Value};

use crate::core::Shared;
use crate::db_mirror::{FILE_DEPTH, truthy};
use crate::durable;

/// net-guard.js MAX_PUSH_ENDPOINT and server.js MAX_PUSH_KEY.
const MAX_PUSH_ENDPOINT: usize = 2048;
const MAX_PUSH_KEY: usize = 256;

/// `db.users`: the rows, or none when the field is not an array.
pub fn users(db: &Value) -> &[Value] {
    db.get("users").and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

/// `db.users.find(u => u.id === uid)`
pub fn find_user<'a>(db: &'a Value, uid: &str) -> Option<&'a Value> {
    users(db).iter().find(|u| u.get("id").and_then(Value::as_str) == Some(uid))
}

fn parse_object(bytes: &[u8]) -> Result<Value, String> {
    match jsjson::parse(bytes, FILE_DEPTH) {
        Ok(v @ Value::Object(_)) => Ok(v),
        Ok(_) => Err("not an object".into()),
        Err(e) => Err(format!("{e:?}")),
    }
}

/// server.js `loadDb`. Only a missing file starts empty. An unreadable one is kept aside as
/// `db.json.unreadable-<ms>`, then `db.json.bak` is used; with neither readable it is an `Err`
/// (Node: `process.exit(1)`), never a new empty instance.
pub fn load(data: &Path) -> Result<Value, String> {
    let file = data.join("db.json");
    let raw = match std::fs::read(&file) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let mut o = Map::new();
            for k in ["users", "creds", "subs", "invites"] {
                o.insert(k.into(), Value::Array(vec![]));
            }
            return Ok(Value::Object(o));
        }
        Err(e) => return Err(format!("db.json cannot be read: {e}")),
    };
    let err = match parse_object(&raw) {
        Ok(v) => return Ok(v),
        Err(e) => e,
    };
    let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let aside = format!("db.json.unreadable-{ms}");
    // a copy that cannot be kept is no reason to carry on from .bak: the damaged file may be all there is
    if let Err(e) = durable::write(&data.join(&aside), &raw, Some(0o600)) {
        eprintln!("db.json cannot be read ({err}) and a copy of it could not be kept aside ({e}). Refusing to start.");
        return Err("db.json is unreadable and could not be copied aside".into());
    }
    eprintln!("db.json cannot be read ({err}); kept a copy as {aside}");
    match std::fs::read(data.join("db.json.bak")).map_err(|e| e.to_string()).and_then(|b| parse_object(&b)) {
        Ok(bak) => {
            eprintln!("db.json: using db.json.bak, the copy of the last save");
            Ok(bak)
        }
        Err(_) => {
            eprintln!("db.json: no readable db.json.bak either. Refusing to start: restore db.json from a backup.");
            Err("db.json is unreadable and so is db.json.bak".into())
        }
    }
}

/// `db.x = db.x || []`: a missing or falsy field becomes `[]` (in place if it was there).
fn default_array(db: &mut Value, k: &str) {
    if !db.get(k).is_some_and(truthy) {
        db[k] = Value::Array(vec![]);
    }
}

/// What `String(v ?? '').length` says, enough for a push endpoint: long only when a string (or an
/// array of them, which `String` joins).
fn text_len(v: Option<&Value>) -> usize {
    match v {
        None | Some(Value::Null) => 0,
        Some(Value::String(s)) => jsjson::js_len(s),
        Some(Value::Array(a)) => a.iter().map(|x| text_len(Some(x))).sum::<usize>() + a.len().saturating_sub(1),
        Some(Value::Object(_)) => "[object Object]".len(),
        Some(other) => jsjson::to_compact(other).len(),
    }
}

/// Drop, once at boot, a subscription row from before the size limits. Returns how many went.
fn drop_oversized_subs(db: &mut Value) -> usize {
    let Some(Value::Array(subs)) = db.get_mut("subs") else { return 0 };
    let n = subs.len();
    let too_big = |v: Option<&Value>| matches!(v, Some(Value::String(s)) if jsjson::js_len(s) > MAX_PUSH_KEY);
    subs.retain(|s| {
        let keys = s.get("keys");
        !(text_len(s.get("endpoint")) > MAX_PUSH_ENDPOINT || too_big(keys.and_then(|k| k.get("p256dh"))) || too_big(keys.and_then(|k| k.get("auth"))))
    });
    n - subs.len()
}

/// `loadDb` plus the defaults and the migration, as the first lines of server.js run them.
pub fn load_migrated(data: &Path) -> Result<(Value, usize), String> {
    let mut db = load(data)?;
    for k in ["users", "creds", "subs", "invites", "deviceLinks"] {
        default_array(&mut db, k);
    }
    let dropped = drop_oversized_subs(&mut db);
    if dropped > 0 {
        eprintln!("push: dropped {dropped} oversized subscription(s)");
    }
    Ok((db, dropped))
}

/// The boot of the db: load, migrate, and save when the migration changed something (Node's boot save).
pub async fn boot(sh: &Arc<Shared>) -> Result<(), String> {
    let data = sh.cfg.data.clone();
    let (db, dropped) = tokio::task::spawn_blocking(move || load_migrated(&data)).await.map_err(|e| e.to_string())??;
    sh.with_core(|c| c.db = db);
    if dropped > 0 {
        let ((), saved) = sh.mutate(|_| ()).await;
        saved.map_err(|e| format!("db save failed {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // tests write and read the files they made
mod tests {
    use super::*;
    use crate::durable::test_util::scratch;
    use serde_json::json;

    fn keys(v: &Value) -> Vec<&str> {
        v.as_object().unwrap().keys().map(String::as_str).collect()
    }

    #[test]
    fn a_missing_file_starts_empty_with_node_s_field_order() {
        let d = scratch("db-new");
        let (db, dropped) = load_migrated(&d).unwrap();
        assert_eq!(dropped, 0);
        assert_eq!(keys(&db), ["users", "creds", "subs", "invites", "deviceLinks"]);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn defaults_fill_missing_and_falsy_fields_in_place_and_keep_the_rest() {
        let d = scratch("db-def");
        std::fs::write(d.join("db.json"), r#"{"x":1,"subs":null,"users":[{"id":"a"}],"deviceLinks":0,"extra":{"k":[1]}}"#).unwrap();
        let (db, _) = load_migrated(&d).unwrap();
        assert_eq!(keys(&db), ["x", "subs", "users", "deviceLinks", "extra", "creds", "invites"]);
        assert_eq!(db["subs"], json!([]));
        assert_eq!(find_user(&db, "a").unwrap()["id"], "a");
        assert!(find_user(&db, "b").is_none());
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn oversized_subscriptions_go_and_a_valid_one_stays() {
        let d = scratch("db-subs");
        let big = "e".repeat(2049);
        let k = "k".repeat(257);
        let db = json!({"subs": [
            {"endpoint": "https://p/ok", "keys": {"p256dh": "a", "auth": "b"}},
            {"endpoint": big},
            {"endpoint": "https://p/2", "keys": {"p256dh": k}},
            {"endpoint": "e".repeat(2048)},
            7
        ]});
        std::fs::write(d.join("db.json"), jsjson::to_compact(&db)).unwrap();
        let (db, dropped) = load_migrated(&d).unwrap();
        assert_eq!(dropped, 2);
        assert_eq!(db["subs"].as_array().unwrap().len(), 3);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn an_unreadable_file_is_kept_aside_and_the_copy_of_the_last_save_is_used() {
        let d = scratch("db-bak");
        std::fs::write(d.join("db.json"), "{\"users\":[{\"id\"").unwrap();
        std::fs::write(d.join("db.json.bak"), r#"{"users":[{"id":"u"}]}"#).unwrap();
        let (db, _) = load_migrated(&d).unwrap();
        assert!(find_user(&db, "u").is_some());
        let aside: Vec<_> = std::fs::read_dir(&d).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).filter(|n| n.starts_with("db.json.unreadable-")).collect();
        assert_eq!(aside.len(), 1);
        assert_eq!(std::fs::read(d.join(&aside[0])).unwrap(), b"{\"users\":[{\"id\"");
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn with_neither_readable_it_refuses_and_touches_nothing_else() {
        for bad in ["", "[1]", "null", "7", "{\"a\":"] {
            let d = scratch("db-none");
            std::fs::write(d.join("db.json"), bad).unwrap();
            assert!(load_migrated(&d).is_err(), "{bad}");
            assert_eq!(std::fs::read(d.join("db.json")).unwrap(), bad.as_bytes());
            std::fs::remove_dir_all(d).unwrap();
        }
    }

    #[test]
    fn a_directory_where_db_json_should_be_is_an_error_not_an_empty_instance() {
        let d = scratch("db-dir");
        std::fs::create_dir(d.join("db.json")).unwrap();
        assert!(load_migrated(&d).is_err());
        std::fs::remove_dir_all(d).unwrap();
    }
}
