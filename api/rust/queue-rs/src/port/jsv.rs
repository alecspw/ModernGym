//! The bits of JavaScript the port leans on, over `serde_json::Value` (preserve_order).
//!
//! Rules this file keeps for the rest of the crate:
//!  - an object's keys are walked with `keys()` (JS order: integer keys first), never `Map::iter`;
//!  - `undefined` is `None`, `null` is `Value::Null`;
//!  - a read that would throw in JS (`null.x`) is a `Result` (`read`).
use serde_json::{Map, Value};
use std::borrow::Cow;
use std::cmp::Ordering;

pub type Obj = Map<String, Value>;
/// A JS value that may be `undefined`.
pub type P<'a> = Option<&'a Value>;

pub fn as_map(v: P<'_>) -> Option<&Obj> {
    match v {
        Some(Value::Object(m)) => Some(m),
        _ => None,
    }
}
pub fn is_array(v: P) -> bool {
    matches!(v, Some(Value::Array(_)))
}
/// `typeof v === 'object' && v` (an array counts, `null` does not).
pub fn is_objecty(v: P) -> bool {
    matches!(v, Some(Value::Object(_) | Value::Array(_)))
}
/// `x?.[k]` for a fixed property name of ours: an object has it or not, nothing else has any of our names.
pub fn get<'a>(v: P<'a>, k: &str) -> P<'a> {
    match v {
        Some(Value::Object(m)) => m.get(k),
        _ => None,
    }
}
/// `x.k`: what JS does when `x` is `undefined` or `null` is throw.
pub fn read<'a>(v: P<'a>, k: &str) -> Result<P<'a>, String> {
    match v {
        None | Some(Value::Null) => Err(format!("TypeError: Cannot read properties of {} (reading '{k}')", if v.is_none() { "undefined" } else { "null" })),
        _ => Ok(get(v, k)),
    }
}
/// `x?.[key]` for a key made at run time: an object's own property, an array's element or `length`, a
/// string's character or `length`. Numbers, booleans, `null` and `undefined` have none.
pub fn index<'a>(v: P<'a>, key: &str) -> Option<Cow<'a, Value>> {
    let elem = |len: usize| key.parse::<usize>().ok().filter(|i| i.to_string() == key && *i < len);
    match v {
        Some(Value::Object(m)) => m.get(key).map(Cow::Borrowed),
        Some(Value::Array(a)) => match elem(a.len()) {
            Some(i) => Some(Cow::Borrowed(&a[i])),
            None if key == "length" => Some(Cow::Owned(Value::from(a.len()))),
            None => None,
        },
        Some(Value::String(s)) => {
            let u = units(s);
            match elem(u.len()) {
                Some(i) => Some(Cow::Owned(crate::js::utf16_string(&u[i..=i]))),
                None if key == "length" => Some(Cow::Owned(Value::from(u.len()))),
                None => None,
            }
        }
        _ => None,
    }
}
/// `Object.keys(m)`.
pub fn keys(m: &Obj) -> Vec<String> {
    jsjson::js_keys(m).into_iter().cloned().collect()
}

pub fn truthy(v: P) -> bool {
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
/// `s.trim() === ''`.
pub fn blank(s: &str) -> bool {
    s.chars().all(is_js_space)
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

/// `String(v)` (and a template literal's, or `+ 'text'`'s, reading of it).
pub fn jstr(v: P) -> String {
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
pub fn num(v: P) -> f64 {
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
/// Strings compared the way JS compares them: by UTF-16 code unit.
pub fn cmp_str(a: &str, b: &str) -> Ordering {
    if a.is_ascii() && b.is_ascii() { a.cmp(b) } else { units(a).cmp(&units(b)) }
}

/// `a === b`. Two parsed objects or arrays are never the same reference.
pub fn strict_eq(a: P, b: P) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(Value::Null), Some(Value::Null)) => true,
        (Some(Value::Bool(x)), Some(Value::Bool(y))) => x == y,
        (Some(Value::Number(x)), Some(Value::Number(y))) => x.as_f64() == y.as_f64(),
        (Some(Value::String(x)), Some(Value::String(y))) => x == y,
        _ => false,
    }
}
/// A key for SameValueZero (`Set`, `Map`, `includes`): `None` for an object or array, which is only
/// ever equal to itself.
pub fn szero(v: P) -> Option<String> {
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

enum Prim {
    S(String),
    N(f64),
}
/// ToPrimitive, as the relational operators read their operands.
fn prim(v: P) -> Prim {
    match v {
        Some(Value::String(s)) => Prim::S(s.clone()),
        Some(Value::Array(_) | Value::Object(_)) => Prim::S(jstr(v)),
        _ => Prim::N(num(v)),
    }
}
/// `a < b`, as JS reads it: two strings by code unit, anything else as numbers (NaN is never smaller).
pub fn lt(a: P, b: P) -> bool {
    match (prim(a), prim(b)) {
        (Prim::S(x), Prim::S(y)) => cmp_str(&x, &y) == Ordering::Less,
        (x, y) => {
            let n = |p: Prim| match p {
                Prim::N(f) => f,
                Prim::S(s) => str_to_number(&s),
            };
            n(x) < n(y)
        }
    }
}
/// `a <= b` (`!(b < a)`, except that NaN is false).
pub fn le(a: P, b: P) -> bool {
    !lt(b, a) && !has_nan(a, b)
}
pub fn gt(a: P, b: P) -> bool {
    lt(b, a)
}
/// `a >= b`.
pub fn ge(a: P, b: P) -> bool {
    !lt(a, b) && !has_nan(a, b)
}
fn has_nan(a: P, b: P) -> bool {
    match (prim(a), prim(b)) {
        (Prim::S(_), Prim::S(_)) => false,
        (x, y) => {
            let n = |p: Prim| match p {
                Prim::N(f) => f,
                Prim::S(s) => str_to_number(&s),
            };
            n(x).is_nan() || n(y).is_nan()
        }
    }
}
