//! The signatures the bridge calls (`rust-anything refresh` reads this file and rewrites `lib.rs`).
//! The module itself is `port/queue.rs`; `port/jsv.rs` and `port/date.rs` are the JavaScript it needs,
//! shared with `nudge-rs`.

#![forbid(unsafe_code)]

pub mod date;
pub mod jsv;
mod pinned;
pub mod queue;

use crate::js;
use jsv::{P, jstr};
use serde_json::Value;

/// A JS `undefined` that the scaffold's wire marks as `{"$undefined":true}`.
fn opt(v: &Value) -> P<'_> {
    if js::is_undefined(v) { None } else { Some(v) }
}
fn text(s: &str) -> Value {
    Value::String(s.to_owned())
}

/// Port of `dayPick` (`queue.js:127`).
pub fn day_pick(s: Value, iso: Value) -> Result<Value, String> {
    Ok(Value::Array(queue::day_pick_ids(opt(&s), &jstr(opt(&iso))).iter().map(|id| text(id)).collect()))
}

/// Port of `pinState` (`queue.js:168`).
pub fn pin_state(s: Value, id: Value, today: Option<Value>, iso: Value) -> Result<Value, String> {
    let default;
    let today = match today.as_ref().and_then(opt) {
        Some(t) => Some(t),
        None => {
            default = text(&queue::default_today(opt(&s))?);
            Some(&default)
        }
    };
    Ok(queue::pin_state(opt(&s), opt(&id), today, opt(&iso))?.map_or(Value::Null, text))
}

/// Port of `loopIds` (`queue.js:203`): a `Set`, which crosses as `{"$set": [...]}`.
pub fn loop_ids(s: Value) -> Result<Value, String> {
    Ok(serde_json::json!({ "$set": queue::loop_ids(opt(&s))? }))
}

/// Port of `effectiveRoutineId` (`queue.js:210`).
pub fn effective_routine_id(s: Value, iso: Value, today: Option<Value>) -> Result<Value, String> {
    Ok(queue::effective_routine_id(opt(&s), opt(&iso), today.as_ref().and_then(opt))?.unwrap_or(Value::Null))
}

/// Port of `queueLiveOn` (`queue.js:240`).
pub fn queue_live_on(s: Value, iso: Value) -> Result<Value, String> {
    Ok(Value::Bool(queue::queue_live_on(opt(&s), opt(&iso))?))
}
