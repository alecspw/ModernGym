//! The signatures the bridge calls (`rust-anything refresh` reads this file and rewrites `lib.rs`).
//! The module itself is `port/nudge.rs`, which reads state the way `queue-rs` does.

#![forbid(unsafe_code)]

pub mod nudge;
mod pinned;

use crate::js;
use queue_rs::port::jsv::P;
use serde_json::Value;

/// A JS `undefined` that the scaffold's wire marks as `{"$undefined":true}`.
fn opt(v: &Value) -> P<'_> {
    if js::is_undefined(v) { None } else { Some(v) }
}

/// Port of `toneOf` (`nudge.js:14`).
pub fn tone_of(r: Value) -> Result<Value, String> {
    Ok(Value::String(nudge::tone_of(opt(&r)).to_owned()))
}

/// Port of `nudgeMinute` (`nudge.js:22`).
pub fn nudge_minute(reminder_time: Value) -> Result<Value, String> {
    Ok(nudge::nudge_minute(opt(&reminder_time)).map_or(Value::Null, js::number))
}

/// Port of `nudgeWindowOpen` (`nudge.js:29`).
pub fn nudge_window_open(reminder_time: Value, hhmm: Value) -> Result<Value, String> {
    Ok(Value::Bool(nudge::nudge_window_open(opt(&reminder_time), opt(&hhmm))))
}

/// Port of `excusedOn` (`nudge.js:42`).
pub fn excused_on(s: Value, iso: Value) -> Result<Value, String> {
    Ok(Value::Bool(nudge::excused_on(opt(&s), opt(&iso))))
}

/// Port of `nudgeFor` (`nudge.js:60`).
pub fn nudge_for(state: Value, iso: Value) -> Result<Value, String> {
    Ok(nudge::nudge_for(state, opt(&iso))?.unwrap_or(Value::Null))
}

/// Port of `lineIndex` (`nudge.js:74`).
pub fn line_index(iso: Value, n: Value) -> Result<Value, String> {
    // `n` may be NaN or infinite, which cross as `{"$num": ...}` markers.
    let n = js::as_number(&n).unwrap_or_else(|| queue_rs::port::jsv::num(opt(&n)));
    Ok(js::number(nudge::line_index(opt(&iso), n)))
}
