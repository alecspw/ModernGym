//! The Rust port of `sync-stamps.js` (HANDOFF-rust-plan.md U1, risk R4: an acknowledged write is
//! never lost or silently changed). The logic is in `port/stamps.rs`, line by line from the JS;
//! `port/jsv.rs` holds the JavaScript semantics it leans on. This file only adapts the generated
//! signatures (JSON values in, JSON values out; `undefined` is the `{"$undefined":true}` marker).
//! After changing a signature, run `rust-anything refresh`; `rust-anything diff` checks behavior
//! against what the source recorded, and `tests/parity.rs` runs the seeded fixtures byte for byte.

#![forbid(unsafe_code)]

mod jsv;
mod pinned;
mod stamps;

use crate::js;
use jsv::{opt, out, truthy};
use serde_json::Value;

pub use stamps::Opts;

/// Port of `mergeDeletions` (`sync-stamps.js:88`).
pub fn merge_deletions(a: Value, b: Value) -> Result<Value, String> {
    Ok(stamps::merge_deletions(opt(&a), opt(&b)).unwrap_or(Value::Null))
}

/// Port of `mergeEdits` (`sync-stamps.js:101`).
pub fn merge_edits(a: Value, b: Value) -> Result<Value, String> {
    Ok(stamps::merge_edits(opt(&a), opt(&b)).unwrap_or(Value::Null))
}

/// Port of `highestStamp` (`sync-stamps.js:109`).
pub fn highest_stamp(s: Value) -> Result<Value, String> {
    Ok(js::number(stamps::highest_stamp(opt(&s))))
}

/// Port of `stampEntry` (`sync-stamps.js:131`).
///
/// The original changes `x` in place: this port takes it by `&mut` and must leave it as the original does. `record` keeps the arguments after each call and the output; `diff` compares both.
pub fn stamp_entry(old: Value, x: &mut Value, now: Value) -> Result<Value, String> {
    stamps::stamp_entry(opt(&old), x, opt(&now));
    Ok(x.clone())
}

/// Port of `cleanChallenges` (`sync-stamps.js:371`).
pub fn clean_challenges(v: Value) -> Result<Value, String> {
    Ok(stamps::clean_challenges(opt(&v)).unwrap_or(Value::Null))
}

/// Port of `mergeChallenges` (`sync-stamps.js:380`).
pub fn merge_challenges(a: Value, b: Value) -> Result<Value, String> {
    Ok(out(stamps::merge_challenges(opt(&a), opt(&b))))
}

/// Port of `snapshotKey` (`sync-stamps.js:401`).
pub fn snapshot_key(x: Value) -> Result<Value, String> {
    Ok(stamps::snapshot_key(opt(&x)).map_or(Value::Null, Value::String))
}

/// Port of `mergeCoach` (`sync-stamps.js:422`).
pub fn merge_coach(win: Value, other: Value) -> Result<Value, String> {
    Ok(out(stamps::merge_coach(opt(&win), opt(&other))?))
}

/// Port of `orderMoved` (`sync-stamps.js:452`).
pub fn order_moved(a: Value, b: Value) -> Result<Value, String> {
    Ok(Value::Bool(stamps::order_moved(opt(&a), opt(&b))))
}

/// Port of `keepUnknown` (`sync-stamps.js:548`).
pub fn keep_unknown(cur: Value, next: &mut Value) -> Result<Value, String> {
    stamps::keep_unknown(&cur, next);
    Ok(next.clone())
}

/// Port of `stampPut` (`sync-stamps.js:591`).
///
/// The original changes `next`, `arg2` in place: this port takes it by `&mut` and must leave it as the original does. `record` keeps the arguments after each call and the output; `diff` compares both.
pub fn stamp_put(cur: Value, next: &mut Value, arg2: &mut Value) -> Result<Value, String> {
    // `{ overRead = false, stamped = false, now = Date.now(), report = null } = {}`
    let (opts, mut report) = match Some(arg2).filter(|v| !js::is_undefined(v)) {
        None => (Opts { over_read: false, stamped: false, now: None }, None),
        Some(Value::Null) => {
            return Err("TypeError: Cannot destructure property 'overRead' of 'undefined' or 'null'".into());
        }
        Some(Value::Object(m)) => {
            let flag = |k: &str| truthy(m.get(k).filter(|v| !js::is_undefined(v)));
            let opts = Opts { over_read: flag("overRead"), stamped: flag("stamped"), now: m.get("now").filter(|v| !js::is_undefined(v)).cloned() };
            (opts, m.get_mut("report").filter(|v| !js::is_undefined(v)))
        }
        Some(_) => (Opts { over_read: false, stamped: false, now: None }, None),
    };
    stamps::stamp_put(opt(&cur), next, &opts, &mut report)?;
    Ok(next.clone())
}
