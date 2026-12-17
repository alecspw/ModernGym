//! The bits of JavaScript the port leans on, over `serde_json::Value` (preserve_order).
//!
//! Rules this file keeps for the rest of the crate:
//!  - an object's keys are walked with `keys()` (JS order: integer keys first), never `Map::iter`;
//!  - deleting a key is `shift_remove` (Node's `delete` keeps the order of the others);
//!  - `undefined` is `None`, `null` is `Value::Null`.
use crate::js;
use serde_json::{Map, Value};
use std::collections::HashSet;

pub type Obj = Map<String, Value>;

pub fn is_map(v: Option<&Value>) -> bool {
    matches!(v, Some(Value::Object(_)))
}
pub fn as_map(v: Option<&Value>) -> Option<&Obj> {
    match v {
        Some(Value::Object(m)) => Some(m),
        _ => None,
    }
}
/// `list(v)` of the module: the array, or nothing.
pub fn list(v: Option<&Value>) -> &[Value] {
    match v {
        Some(Value::Array(a)) => a,
        _ => &[],
    }
}
pub fn is_array(v: Option<&Value>) -> bool {
    matches!(v, Some(Value::Array(_)))
}
/// `x?.[k]` for an object `x`; anything else has none of our keys.
pub fn get<'a>(v: Option<&'a Value>, k: &str) -> Option<&'a Value> {
    match v {
        Some(Value::Object(m)) => m.get(k),
        _ => None,
    }
}
pub fn keys(m: &Obj) -> Vec<String> {
    jsjson::js_keys(m).into_iter().cloned().collect()
}
/// `Object.keys(a)` then those of `b` not in `a`: `new Set([...Object.keys(a), ...Object.keys(b)])`.
pub fn union_keys(a: &Obj, b: &Obj) -> Vec<String> {
    let mut out = keys(a);
    let seen: HashSet<String> = out.iter().cloned().collect();
    out.extend(keys(b).into_iter().filter(|k| !seen.contains(k)));
    out
}
/// `Object.entries(m)` (cloned, in JS order).
pub fn entries(m: &Obj) -> Vec<(String, Value)> {
    jsjson::js_keys(m).into_iter().map(|k| (k.clone(), m[k.as_str()].clone())).collect()
}
pub fn empty() -> &'static Obj {
    static E: std::sync::OnceLock<Obj> = std::sync::OnceLock::new();
    E.get_or_init(Obj::new)
}

pub fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}

fn is_js_space(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
        || ('\u{2000}'..='\u{200a}').contains(&c)
}
fn radix(s: &str, base: u32) -> f64 {
    if s.is_empty() {
        return f64::NAN;
    }
    let mut n = 0.0f64;
    for c in s.chars() {
        match c.to_digit(base) {
            Some(d) => n = n * f64::from(base) + f64::from(d),
            None => return f64::NAN,
        }
    }
    n
}
/// `Number(string)`.
fn str_to_number(s: &str) -> f64 {
    // A lone-surrogate marker is never a number.
    let t = s.trim_matches(is_js_space);
    if t.is_empty() {
        return 0.0;
    }
    let b = t.as_bytes();
    if b.len() > 2 && b[0] == b'0' {
        match b[1] {
            b'x' | b'X' => return radix(&t[2..], 16),
            b'o' | b'O' => return radix(&t[2..], 8),
            b'b' | b'B' => return radix(&t[2..], 2),
            _ => {}
        }
    }
    let (sign, rest) = match b[0] {
        b'-' => (-1.0, &t[1..]),
        b'+' => (1.0, &t[1..]),
        _ => (1.0, t),
    };
    if rest == "Infinity" {
        return sign * f64::INFINITY;
    }
    // Rust would also take "inf", "nan", "1_0"; JS takes only decimal digits, '.', and an exponent.
    if !rest.bytes().all(|c| c.is_ascii_digit() || matches!(c, b'.' | b'e' | b'E' | b'+' | b'-')) || rest.starts_with(['+', '-']) {
        return f64::NAN;
    }
    rest.parse::<f64>().map_or(f64::NAN, |n| sign * n)
}

/// `String(v)` (and a template literal's `${v}`).
pub fn jstr(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(n @ Value::Number(_)) => String::from_utf8(jsjson::to_compact(n)).unwrap_or_default(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(a)) => a.iter().map(|x| if x.is_null() { String::new() } else { jstr(Some(x)) }).collect::<Vec<_>>().join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}

/// `Number(v)`: NaN where JS gives NaN.
pub fn num(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => str_to_number(s),
        Some(Value::Array(_)) => str_to_number(&jstr(v)),
        Some(Value::Object(_)) => f64::NAN,
    }
}
/// `Number(v) || 0`.
pub fn n0(v: Option<&Value>) -> f64 {
    let n = num(v);
    if n.is_nan() || n == 0.0 { 0.0 } else { n }
}
/// A number as JSON.stringify would write it (a non-finite one is `null`).
pub fn fval(n: f64) -> Value {
    serde_json::Number::from_f64(n).map_or(Value::Null, Value::Number)
}

/// `JSON.stringify(v)` of a value; `None` for `undefined`.
pub fn stringify(v: Option<&Value>) -> Option<Vec<u8>> {
    v.map(jsjson::to_compact)
}
/// `same`: JSON.stringify(x) === JSON.stringify(y).
pub fn same(x: Option<&Value>, y: Option<&Value>) -> bool {
    stringify(x) == stringify(y)
}

/// The UTF-16 code units of a string as JS holds it (jsjson keeps a lone surrogate as a marker pair).
pub fn units(s: &str) -> Vec<u16> {
    let mut out = Vec::with_capacity(s.len());
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c == jsjson::MARK {
            match it.next() {
                Some(n) if n != jsjson::MARK => out.push((0xD800 + (n as u32 - 0xF0000)) as u16),
                _ => out.push(0xFDD0),
            }
        } else {
            let mut b = [0u16; 2];
            out.extend_from_slice(c.encode_utf16(&mut b));
        }
    }
    out
}
/// `.length` of a JSON text (always well formed, escapes included).
pub fn text_len(bytes: &[u8]) -> usize {
    String::from_utf8_lossy(bytes).encode_utf16().count()
}

/// `a === b`.
pub fn strict_eq(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(Value::Null), Some(Value::Null)) => true,
        (Some(Value::Bool(x)), Some(Value::Bool(y))) => x == y,
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(Value::String(x)), Some(Value::String(y))) => x == y,
        _ => false, // objects and arrays: two parsed values are never the same reference
    }
}
/// A key for SameValueZero (`Set`, `Map`, `includes`): `None` for an object or array, which is only
/// ever equal to itself.
pub fn szero(v: Option<&Value>) -> Option<String> {
    match v {
        None => Some("u".into()),
        Some(Value::Null) => Some("n".into()),
        Some(Value::Bool(b)) => Some(format!("b{b}")),
        Some(Value::Number(n)) => {
            let f = n.as_f64().unwrap_or(f64::NAN);
            Some(if f == 0.0 { "d0".into() } else { format!("d{f:e}") })
        }
        Some(Value::String(s)) => Some(format!("s{s}")),
        Some(_) => None,
    }
}

/// `Array.prototype.sort()` of strings: by UTF-16 code units.
pub fn sort_strings(v: &mut [String]) {
    v.sort_by_cached_key(|s| units(s));
}
/// `a <= b` for two JS strings.
pub fn str_le(a: &[u8], b: &[u8]) -> bool {
    units(&String::from_utf8_lossy(a)) <= units(&String::from_utf8_lossy(b))
}

/// `JSON.parse(JSON.stringify(v))` of data that came from JSON.
pub fn clone_json(v: &Value) -> Value {
    v.clone()
}

/// A JS `undefined` that the scaffold's wire marks as `{"$undefined":true}`.
pub fn opt(v: &Value) -> Option<&Value> {
    if js::is_undefined(v) { None } else { Some(v) }
}
pub fn out(v: Option<Value>) -> Value {
    v.unwrap_or_else(js::undefined)
}
