//! server.js `commitState` and the 409 rule of `PUT /api/data`, line by line (HANDOFF-rust-plan.md
//! 12.3, R1/R4). Pure: the caller runs these inside `state::with_state`, against the document read
//! under the profile's lock, and `with_state` stores the result before anyone is answered. K1's
//! `PUT /api/token/data` reuses `commit_state`.
use serde_json::{Map, Value};

use crate::body::HttpError;
use crate::db_mirror::truthy;
use crate::state::Step;

/// server.js WID_KEEP: how many earlier write ids a document keeps.
const WID_KEEP: usize = 50;

fn obj<const N: usize>(pairs: [(&str, Value); N]) -> Value {
    Value::Object(Map::from_iter(pairs.into_iter().map(|(k, v)| (k.to_owned(), v))))
}

/// `cur?.[k]`: a field of a stored document that is an object (any other JSON value has none).
fn field<'a>(cur: Option<&'a Value>, k: &str) -> Option<&'a Value> {
    cur.and_then(Value::as_object).and_then(|m| m.get(k))
}

/// `cur?._rev || 0`
pub fn cur_rev(cur: Option<&Value>) -> Value {
    field(cur, "_rev").filter(|v| truthy(v)).cloned().unwrap_or(Value::from(0))
}

/// JS `===` between two JSON values from different sources: objects and arrays are never the same one.
fn strict_eq(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::String(x), Value::String(y)) => x == y,
        (Value::Bool(x), Value::Bool(y)) => x == y,
        (Value::Null, Value::Null) => true,
        _ => false,
    }
}

/// JS `String(v)` for the values `curRev` can be (a truthy stored `_rev`).
fn js_string(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(_) | Value::Bool(_) | Value::Null => String::from_utf8(jsjson::to_compact(v)).expect("json is utf-8"),
        Value::Object(_) => "[object Object]".into(),
        // shortcut: Array.prototype.join of nested values is not modelled; only a hand-edited file has an array `_rev`
        Value::Array(a) => a.iter().map(|x| if x.is_null() { String::new() } else { js_string(x) }).collect::<Vec<_>>().join(","),
    }
}

/// JS `curRev + k`: a number adds, `true` is 1, anything else is concatenated as text.
fn js_plus(v: &Value, k: u64) -> Value {
    match v {
        Value::Number(n) => {
            let f = n.as_f64().unwrap_or(0.0) + k as f64;
            // a whole number stays an integer Value (jsjson writes both the same way)
            if f.fract() == 0.0 && f.abs() < 9.0e15 { Value::from(f as i64) } else { serde_json::Number::from_f64(f).map_or(Value::Null, Value::Number) }
        }
        Value::Bool(b) => Value::from(u64::from(*b) + k),
        Value::Null => Value::from(k),
        other => Value::String(format!("{}{k}", js_string(other))),
    }
}

/// JS `Number(v) || 0`.
fn num0(v: Option<&Value>) -> f64 {
    let n = match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => crate::session_mint::js_number(s),
        // `Number(arr)` is `Number(String(arr))`: [] and [null] are 0, [[5]] is 5, [true] and [1,2] are NaN
        Some(a @ Value::Array(_)) => crate::session_mint::js_number(&js_string(a)),
        Some(_) => f64::NAN,
    };
    if n.is_nan() { 0.0 } else { n }
}

/// server.js `forClient`: a stored document without the server's own notes `_unstamped` and `_prior`.
pub fn for_client(s: Option<&Value>) -> Value {
    match s {
        None => Value::Null,
        Some(Value::Object(m)) if m.contains_key("_unstamped") || m.contains_key("_prior") => {
            Value::Object(m.iter().filter(|(k, _)| *k != "_unstamped" && *k != "_prior").map(|(k, v)| (k.clone(), v.clone())).collect())
        }
        Some(v) => v.clone(),
    }
}

/// The 409 of `PUT /api/data` (and K1's token write): `baseRev` set and not the current revision, or
/// a `baseWid` string that is not the stored `_wid`. `Some(body)` = refuse with that body.
pub fn conflict(cur: Option<&Value>, base_rev: Option<&Value>, base_wid: Option<&Value>) -> Option<Value> {
    let cur_rev = cur_rev(cur);
    // `body.baseRev != null`: missing and null are the same
    let base = base_rev.filter(|v| !v.is_null())?;
    let stale_rev = !strict_eq(base, &cur_rev);
    let stale_wid = matches!(base_wid, Some(Value::String(_)))
        && field(cur, "_wid").is_some_and(truthy)
        && !strict_eq(base_wid.expect("checked"), field(cur, "_wid").expect("checked"));
    (stale_rev || stale_wid).then(|| obj([("error", "conflict".into()), ("rev", cur_rev), ("state", for_client(cur))]))
}

/// `overRead`: the writer sent the revision it read and it is the current one.
pub fn over_read(cur: Option<&Value>, base_rev: Option<&Value>) -> bool {
    base_rev.filter(|v| !v.is_null()).is_some_and(|b| strict_eq(b, &cur_rev(cur)))
}

fn new_wid() -> String {
    let mut b = [0u8; 8];
    getrandom::fill(&mut b).expect("the OS random source");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn invalid_state() -> Step<(u16, Value)> {
    Step::Keep((400, obj([("error", "invalid state".into())])))
}

/// server.js `commitState(uid, cur, state, { overRead, stamped })`: `cur` is the stored document,
/// `state` the one to store. `Write(doc, (200, body))` to store `doc` and answer `body`, or
/// `Keep((400, body))`. A non-RangeError throw of `stampPut` is Node's catch-all 500.
/// Not ported, refused in the core image: `integrations.onStateWrite` and its `running` workout.
pub fn commit_state(cur: Option<Value>, mut state: Map<String, Value>, over_read: bool, stamped: bool, key: &str) -> Result<Step<(u16, Value)>, HttpError> {
    let cur_rev = cur_rev(cur.as_ref());
    // in-progress workouts stay device-local
    state.shift_remove("active");
    // "Reset everything" stamps the profile; the stamp only moves forward
    let stored_reset = num0(field(cur.as_ref(), "resetAt"));
    if stored_reset > num0(state.get("resetAt")) {
        // `state.resetAt = cur.resetAt`: a stored doc without one (a negative resetAt sent) leaves it
        // undefined, which JSON.stringify drops
        match field(cur.as_ref(), "resetAt") {
            Some(r) => {
                state.insert("resetAt".into(), r.clone());
            }
            None => {
                state.shift_remove("resetAt");
            }
        }
        match field(cur.as_ref(), "resetIds") {
            Some(ids @ (Value::Object(_) | Value::Array(_))) => {
                state.insert("resetIds".into(), ids.clone());
            }
            _ => {
                state.shift_remove("resetIds");
            }
        }
    }
    // `_wids` only reads `cur`, so it is taken before `cur` goes into stampPut
    let mut wids: Vec<Value> = match field(cur.as_ref(), "_wids") {
        Some(Value::Array(a)) => a.clone(),
        _ => Vec::new(),
    };
    if let Some(w) = field(cur.as_ref(), "_wid").filter(|v| truthy(v)) {
        wids.push(w.clone());
    }
    wids.retain(Value::is_string);
    let wids = wids.split_off(wids.len().saturating_sub(WID_KEEP));
    // stampPut(cur, state, { overRead, stamped, report })
    let mut next = Value::Object(state);
    let mut opts = obj([("overRead", over_read.into()), ("stamped", stamped.into()), ("report", Value::Object(Map::new()))]);
    if let Err(e) = sync_stamps_rs::port::stamp_put(cur.unwrap_or(Value::Null), &mut next, &mut opts) {
        if e.starts_with("RangeError") {
            return Ok(invalid_state());
        }
        eprintln!("{key} {e}");
        return Err(HttpError::new(500, "server error"));
    }
    let changed = opts.get("report").and_then(|r| r.get("changed")).is_some_and(truthy);
    let Value::Object(mut state) = next else { unreachable!("stampPut keeps an object an object") };
    // server-owned; one further when the server put back something the writer left out
    state.insert("_rev".into(), js_plus(&cur_rev, if changed { 2 } else { 1 }));
    state.insert("_wids".into(), Value::Array(wids));
    let wid = new_wid();
    state.insert("_wid".into(), Value::String(wid.clone()));
    let ts = state.get("_ts").filter(|v| truthy(v)).cloned().unwrap_or(Value::Null);
    let body = obj([("ok", true.into()), ("ts", ts), ("rev", js_plus(&cur_rev, 1)), ("wid", wid.into())]);
    Ok(Step::Write(Value::Object(state), (200, body)))
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod tests {
    use super::*;
    use serde_json::json;

    fn commit(cur: Value, state: Value, over: bool, stamped: bool) -> (Option<Value>, u16, Value) {
        let cur = (!cur.is_null()).then_some(cur);
        match commit_state(cur, state.as_object().unwrap().clone(), over, stamped, "PUT /api/data").unwrap() {
            Step::Write(doc, (s, b)) => (Some(doc), s, b),
            Step::Keep((s, b)) => (None, s, b),
        }
    }

    #[test]
    fn revision_write_ids_and_active() {
        let wids: Vec<String> = (0..60).map(|i| format!("w{i}")).collect();
        let cur = json!({"_rev": 7, "_wid": "last", "_wids": wids});
        let (doc, s, b) = commit(cur, json!({"_ts": 5, "active": {"x": 1}, "unit": "kg"}), true, true);
        let doc = doc.unwrap();
        assert_eq!(s, 200);
        assert_eq!(doc["_rev"], json!(8));
        assert!(doc.get("active").is_none());
        let w = doc["_wids"].as_array().unwrap();
        assert_eq!(w.len(), 50);
        assert_eq!(w[49], json!("last"));
        assert_eq!(w[0], json!("w11"));
        let wid = doc["_wid"].as_str().unwrap();
        assert!(wid.len() == 16 && wid.bytes().all(|c| c.is_ascii_hexdigit()));
        assert_eq!(b, json!({"ok": true, "ts": 5, "rev": 8, "wid": wid}));
    }

    #[test]
    fn reset_only_moves_forward() {
        let cur = json!({"_rev": 1, "resetAt": 100, "resetIds": {"w": ["a"]}});
        let (doc, ..) = commit(cur.clone(), json!({"resetAt": 50, "resetIds": {"w": ["b"]}}), false, true);
        let doc = doc.unwrap();
        assert_eq!((doc["resetAt"].clone(), doc["resetIds"].clone()), (json!(100), json!({"w": ["a"]})));
        let (doc, ..) = commit(json!({"resetAt": "100", "resetIds": 3}), json!({"resetIds": {"x": 1}}), false, true);
        let doc = doc.unwrap();
        assert_eq!(doc["resetAt"], json!("100"));
        assert!(doc.get("resetIds").is_none());
        let (doc, ..) = commit(cur, json!({"resetAt": 200}), false, true);
        assert_eq!(doc.unwrap()["resetAt"], json!(200));
    }

    #[test]
    fn no_document_yet_and_odd_revisions() {
        let (doc, _, b) = commit(Value::Null, json!({"unit": "kg"}), false, true);
        assert_eq!(doc.unwrap()["_rev"], json!(1));
        assert_eq!(b["ts"], Value::Null);
        assert_eq!(js_plus(&json!("5"), 1), json!("51"));
        assert_eq!(js_plus(&json!(true), 2), json!(3));
        assert_eq!(js_plus(&json!(1.5), 1), json!(2.5));
        assert_eq!(cur_rev(Some(&json!([1]))), json!(0));
    }

    #[test]
    fn a_negative_reset_with_none_stored_is_dropped_not_a_panic() {
        let (doc, s, _) = commit(Value::Null, json!({"resetAt": -1, "unit": "kg"}), false, true);
        assert_eq!(s, 200);
        assert!(doc.unwrap().get("resetAt").is_none());
        let (doc, ..) = commit(json!({"_rev": 2}), json!({"resetAt": "-5", "resetIds": {"a": 1}, "unit": "kg"}), false, true);
        let doc = doc.unwrap();
        assert!(doc.get("resetAt").is_none() && doc.get("resetIds").is_none());
    }

    #[test]
    fn num0_reads_arrays_like_js_number() {
        for (v, want) in [(json!([]), 0.0), (json!([null]), 0.0), (json!([[5]]), 5.0), (json!(["7"]), 7.0), (json!([3]), 3.0), (json!([true]), 0.0), (json!([1, 2]), 0.0), (json!([{}]), 0.0), (json!([[]]), 0.0)] {
            assert_eq!(num0(Some(&v)), want, "{v}");
        }
        assert_eq!(num0(None), 0.0);
        assert_eq!(num0(Some(&json!(" 12 "))), 12.0);
    }

    #[test]
    fn the_409_rules() {
        let cur = json!({"_rev": 3, "_wid": "abc", "_prior": {}, "x": 1});
        let c = Some(&cur);
        assert_eq!(conflict(c, None, Some(&json!("zzz"))), None, "no baseRev: overwrite");
        assert_eq!(conflict(c, Some(&Value::Null), None), None);
        assert_eq!(conflict(c, Some(&json!(3)), None), None);
        assert_eq!(conflict(c, Some(&json!(3.0)), Some(&json!("abc"))), None);
        assert_eq!(conflict(c, Some(&json!(3)), Some(&json!(5))), None, "a baseWid that is not a string is ignored");
        let body = json!({"error": "conflict", "rev": 3, "state": {"_rev": 3, "_wid": "abc", "x": 1}});
        assert_eq!(conflict(c, Some(&json!(2)), None), Some(body.clone()));
        assert_eq!(conflict(c, Some(&json!("3")), None), Some(body.clone()));
        assert_eq!(conflict(c, Some(&json!(3)), Some(&json!("abd"))), Some(body));
        assert_eq!(conflict(None, Some(&json!(1)), None), Some(json!({"error": "conflict", "rev": 0, "state": null})));
        assert_eq!(conflict(Some(&json!({"_rev": 0})), Some(&json!(0)), Some(&json!("x"))), None, "no stored _wid");
        assert!(over_read(c, Some(&json!(3))) && !over_read(c, Some(&json!(2))) && !over_read(c, None));
    }
}
