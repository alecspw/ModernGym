//! `api/nudge.js`, function by function (each names its JS line), over the same JS-reading helpers as `queue-rs`
//! (`queue_rs::port::jsv`), whose `effective_routine_id` and `queue_live_on` it calls.
use queue_rs::port::jsv::{P, as_map, blank, cmp_str, get, index, is_objecty, jstr, lt, strict_eq, truthy};
use queue_rs::port::{date, queue};
use serde_json::{Map, Value};
use std::cmp::Ordering;

type R<T> = Result<T, String>;

pub const NUDGE_TONES: [&str; 3] = ["friendly", "guilt", "drill"];
pub const NUDGE_MAX_MISSES: usize = 3;
pub const NUDGE_LOOKBACK_DAYS: usize = 14;
const EVENING: f64 = 20.0 * 60.0;
const LATEST: f64 = 21.0 * 60.0 + 30.0;
const AFTER_REMINDER: f64 = 120.0;
/// `DAY_NOTE_TAGS` (`nudge.js:42`).
const DAY_NOTE_TAGS: [&str; 4] = ["sick", "travel", "rest", "injured"];

fn text(s: &str) -> Value {
    Value::String(s.to_owned())
}

/// `toneOf` (`nudge.js:14`).
pub fn tone_of(r: P) -> &'static str {
    match get(r, "tone") {
        Some(Value::String(t)) => NUDGE_TONES.iter().find(|n| **n == t).copied().unwrap_or("friendly"),
        _ => "friendly",
    }
}

/// `hhmmToMin` (`nudge.js:16`): `/^(\d{2}):(\d{2})$/` of `v || ''`, NaN when it does not match.
fn hhmm_to_min(v: P) -> f64 {
    let s = if truthy(v) { jstr(v) } else { String::new() };
    let b = s.as_bytes();
    if b.len() != 5 || b[2] != b':' || ![0, 1, 3, 4].iter().all(|i| b[*i].is_ascii_digit()) {
        return f64::NAN;
    }
    let two = |a: u8, c: u8| f64::from(a - b'0') * 10.0 + f64::from(c - b'0');
    two(b[0], b[1]) * 60.0 + two(b[3], b[4])
}

/// `nudgeMinute` (`nudge.js:22`): minutes after midnight the nudge is owed from, `None` after 21:30.
pub fn nudge_minute(reminder_time: P) -> Option<f64> {
    let r = hhmm_to_min(reminder_time);
    let at = EVENING.max(if r.is_nan() { 0.0 } else { r + AFTER_REMINDER });
    (at <= LATEST).then_some(at)
}

/// `nudgeWindowOpen` (`nudge.js:29`).
pub fn nudge_window_open(reminder_time: P, hhmm: P) -> bool {
    let at = nudge_minute(reminder_time);
    let now = hhmm_to_min(hhmm);
    at.is_some_and(|at| now >= at && now <= LATEST)
}

/// `excusedOn` (`nudge.js:42`): a day with a note on it is never a missed day.
pub fn excused_on(s: P, iso: P) -> bool {
    let notes = get(s, "dayNotes");
    let e = if truthy(notes) && is_objecty(notes) { index(notes, &jstr(iso)) } else { None };
    let Some(e) = as_map(e.as_deref()) else { return false };
    matches!(e.get("tag"), Some(Value::String(t)) if DAY_NOTE_TAGS.contains(&t.as_str())) || matches!(e.get("text"), Some(Value::String(t)) if !blank(t))
}

/// `logged` (`nudge.js:39`): `S.workouts.some(w => w.d === iso)`.
fn logged(s: P, iso: P) -> bool {
    matches!(get(s, "workouts"), Some(Value::Array(a)) if a.iter().any(|w| strict_eq(get(Some(w), "d"), iso)))
}

/// `missed` (`nudge.js:51`): the routine a day was supposed to train, when it was not and nothing excuses it.
fn missed(s: P, iso: P) -> R<Option<Value>> {
    if logged(s, iso) || excused_on(s, iso) {
        return Ok(None);
    }
    let Some(rid) = queue::effective_routine_id(s, iso, iso)?.filter(|r| truthy(Some(r))) else { return Ok(None) };
    if queue::queue_live_on(s, iso)? && logged(s, Some(&text(&date::day_before(&jstr(iso))?))) {
        return Ok(None);
    }
    Ok(Some(rid))
}

/// `records` (`nudge.js:38`): the entries that are objects.
fn records(v: Option<Value>) -> Value {
    match v {
        Some(Value::Array(a)) => Value::Array(a.into_iter().filter(|x| matches!(x, Value::Object(_) | Value::Array(_))).collect()),
        _ => Value::Array(vec![]),
    }
}

/// `nudgeFor` (`nudge.js:60`): the routine id to nudge about on `iso`, or none: not a missed day, or 3
/// missed days in a row already since the last workout (back-off). Takes the state, which it changes
/// the way `{ ...state, workouts: records(..), routines: records(..) }` does (a copy in JS).
pub fn nudge_for(state: Value, iso: P) -> R<Option<Value>> {
    let mut m: Map<String, Value> = match state {
        Value::Object(m) => m,
        _ => Map::new(),
    };
    let (workouts, routines) = (m.get_mut("workouts").map(std::mem::take), m.get_mut("routines").map(std::mem::take));
    m.insert("workouts".into(), records(workouts));
    m.insert("routines".into(), records(routines));
    let s = Value::Object(m);
    let s = Some(&s);
    let Some(rid) = missed(s, iso)? else { return Ok(None) };
    let mut last = String::new();
    if let Some(Value::Array(ws)) = get(s, "workouts") {
        for w in ws {
            if let Some(Value::String(d)) = get(Some(w), "d")
                && lt(Some(&text(d)), iso)
                && cmp_str(d, &last) == Ordering::Greater
            {
                last = d.clone();
            }
        }
    }
    let mut misses = 0;
    let mut d = date::day_before(&jstr(iso))?;
    let mut i = 0;
    while i < NUDGE_LOOKBACK_DAYS && cmp_str(&d, &last) == Ordering::Greater {
        if missed(s, Some(&text(&d)))?.is_some() {
            misses += 1;
            if misses >= NUDGE_MAX_MISSES {
                return Ok(None);
            }
        }
        i += 1;
        d = date::day_before(&d)?;
    }
    Ok(Some(rid))
}

/// `lineIndex` (`nudge.js:74`): the day's line index, by date, so a day keeps its line and consecutive days rotate.
pub fn line_index(iso: P, n: f64) -> f64 {
    date::epoch_day(&jstr(iso)) % n
}
