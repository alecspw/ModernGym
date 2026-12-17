//! JSON the way Node reads and writes it: `JSON.parse(buf.toString('utf8'))` and
//! `JSON.stringify(v)` / `JSON.stringify(v, null, 2)`, byte for byte.
//!
//! Lone surrogates (half an emoji, `"\ud83d"`) are legal in JS strings and not in Rust ones.
//! They are kept with an injective marker inside an ordinary `String`:
//!   lone surrogate u  ->  MARK + char(0xF0000 + (u - 0xD800))
//!   a real MARK       ->  MARK MARK
//! MARK is U+FDD0, a noncharacter reserved by Unicode for exactly this kind of internal use.
//! The writer turns markers back into `\udxxx` escapes, so output equals Node's.
use serde::ser::{Serialize, SerializeMap, SerializeSeq, Serializer};
use serde_json::ser::{CharEscape, CompactFormatter, Formatter, PrettyFormatter};
use serde_json::Value;
use std::io::{self, Write};

pub const MARK: char = '\u{FDD0}';
const PUA0: u32 = 0xF0000;

#[derive(Debug, PartialEq)]
pub enum ParseError {
    Invalid,
    TooDeep,
}

/// `JSON.parse(buf.toString('utf8'))`. Invalid UTF-8 becomes U+FFFD like Buffer#toString.
pub fn parse(bytes: &[u8], max_depth: usize) -> Result<Value, ParseError> {
    let text = String::from_utf8_lossy(bytes);
    let (depth, needs_rewrite) = scan(text.as_bytes());
    if depth > max_depth {
        return Err(ParseError::TooDeep);
    }
    let owned;
    let src: &str = if needs_rewrite {
        owned = rewrite(&text);
        &owned
    } else {
        &text
    };
    let mut de = serde_json::Deserializer::from_str(src);
    de.disable_recursion_limit();
    let v = Value::deserialize(&mut de).map_err(|_| ParseError::Invalid)?;
    de.end().map_err(|_| ParseError::Invalid)?;
    Ok(v)
}
use serde::Deserialize;

fn hex4(b: &[u8]) -> Option<u32> {
    if b.len() < 4 {
        return None;
    }
    let s = std::str::from_utf8(&b[..4]).ok()?;
    u32::from_str_radix(s, 16).ok().filter(|_| s.bytes().all(|c| c.is_ascii_hexdigit()))
}

/// Max nesting (outside strings) and whether a lone surrogate escape or a MARK occurs.
fn scan(b: &[u8]) -> (usize, bool) {
    let (mut depth, mut max, mut in_str, mut rw) = (0usize, 0usize, false, false);
    let mut i = 0;
    while i < b.len() {
        let c = b[i];
        if in_str {
            match c {
                b'"' => in_str = false,
                b'\\' => {
                    if b.get(i + 1) == Some(&b'u')
                        && let Some(u) = hex4(&b[i + 2..])
                        && ((0xD800..=0xDFFF).contains(&u) || u == 0xFDD0)
                    {
                        rw = true;
                    }
                    i += 1;
                }
                0xEF if b.get(i + 1) == Some(&0xB7) && b.get(i + 2) == Some(&0x90) => rw = true,
                _ => {}
            }
        } else {
            match c {
                b'"' => in_str = true,
                b'[' | b'{' => {
                    depth += 1;
                    max = max.max(depth);
                }
                b']' | b'}' => depth = depth.saturating_sub(1),
                _ => {}
            }
        }
        i += 1;
    }
    (max, rw)
}

fn push_mark(out: &mut String, u: u32) {
    out.push(MARK);
    out.push(char::from_u32(PUA0 + (u - 0xD800)).unwrap());
}

/// Lone surrogate escapes -> markers, MARK (raw or escaped) -> MARK MARK. Pairs stay escapes.
fn rewrite(text: &str) -> String {
    let b = text.as_bytes();
    let mut out = String::with_capacity(text.len() + 16);
    let (mut i, mut start, mut in_str) = (0usize, 0usize, false);
    while i < b.len() {
        let c = b[i];
        if !in_str {
            if c == b'"' {
                in_str = true;
            }
            i += 1;
            continue;
        }
        match c {
            b'"' => {
                in_str = false;
                i += 1;
            }
            b'\\' if b.get(i + 1) == Some(&b'u') => {
                let u = hex4(&b[i + 2..]);
                match u {
                    Some(hi @ 0xD800..=0xDBFF) => {
                        let lo = if b.get(i + 6) == Some(&b'\\') && b.get(i + 7) == Some(&b'u') { hex4(&b[i + 8..]) } else { None };
                        if matches!(lo, Some(0xDC00..=0xDFFF)) {
                            i += 12; // a proper pair: serde_json decodes it
                        } else {
                            out.push_str(&text[start..i]);
                            push_mark(&mut out, hi);
                            i += 6;
                            start = i;
                        }
                    }
                    Some(lo @ 0xDC00..=0xDFFF) => {
                        out.push_str(&text[start..i]);
                        push_mark(&mut out, lo);
                        i += 6;
                        start = i;
                    }
                    Some(0xFDD0) => {
                        out.push_str(&text[start..i]);
                        out.push(MARK);
                        out.push(MARK);
                        i += 6;
                        start = i;
                    }
                    _ => i += 2,
                }
            }
            b'\\' => i += 2,
            0xEF if b.get(i + 1) == Some(&0xB7) && b.get(i + 2) == Some(&0x90) => {
                out.push_str(&text[start..i + 3]);
                out.push(MARK);
                i += 3;
                start = i;
            }
            _ => i += 1,
        }
    }
    out.push_str(&text[start..]);
    out
}

/// A JS array index: "0" or [1-9][0-9]*, at most 2^32 - 2. Such keys enumerate first, ascending.
pub fn array_index(k: &str) -> Option<u32> {
    let b = k.as_bytes();
    if b.is_empty() || b.len() > 10 || (b.len() > 1 && b[0] == b'0') || !b.iter().all(u8::is_ascii_digit) {
        return None;
    }
    let n: u64 = k.parse().ok()?;
    (n <= 4_294_967_294).then_some(n as u32)
}

/// Keys of an object in JS enumeration order (Object.keys, for..in, JSON.stringify).
pub fn js_keys(m: &serde_json::Map<String, Value>) -> Vec<&String> {
    let mut idx: Vec<(u32, &String)> = m.keys().filter_map(|k| array_index(k).map(|n| (n, k))).collect();
    if idx.is_empty() {
        return m.keys().collect();
    }
    idx.sort_unstable_by_key(|p| p.0);
    let mut out: Vec<&String> = idx.into_iter().map(|p| p.1).collect();
    out.extend(m.keys().filter(|k| array_index(k).is_none()));
    out
}

struct Js<'a>(&'a Value);
impl Serialize for Js<'_> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        match self.0 {
            Value::Array(a) => {
                let mut seq = s.serialize_seq(Some(a.len()))?;
                for v in a {
                    seq.serialize_element(&Js(v))?;
                }
                seq.end()
            }
            Value::Object(m) => {
                let mut map = s.serialize_map(Some(m.len()))?;
                for k in js_keys(m) {
                    map.serialize_entry(k, &Js(&m[k.as_str()]))?;
                }
                map.end()
            }
            v => v.serialize(s),
        }
    }
}

/// serde_json's formatter with JS numbers (ryu-js) and markers turned back into `\udxxx`.
struct JsFmt<F>(F);
macro_rules! num {
    ($($name:ident: $t:ty),*) => {$(
        fn $name<W: ?Sized + Write>(&mut self, w: &mut W, v: $t) -> io::Result<()> {
            let f = v as f64;
            if f.is_finite() { w.write_all(ryu_js::Buffer::new().format_finite(f).as_bytes()) } else { w.write_all(b"null") }
        }
    )*};
}
macro_rules! delegate {
    ($($name:ident($($a:ident: $t:ty),*)),*) => {$(
        fn $name<W: ?Sized + Write>(&mut self, w: &mut W $(, $a: $t)*) -> io::Result<()> { self.0.$name(w $(, $a)*) }
    )*};
}
impl<F: Formatter> Formatter for JsFmt<F> {
    num!(write_i8: i8, write_i16: i16, write_i32: i32, write_i64: i64, write_u8: u8, write_u16: u16, write_u32: u32, write_u64: u64, write_f32: f32, write_f64: f64);
    delegate!(begin_array(), end_array(), begin_array_value(first: bool), end_array_value(),
        begin_object(), end_object(), begin_object_key(first: bool), end_object_key(),
        begin_object_value(), end_object_value(), write_char_escape(e: CharEscape));
    fn write_string_fragment<W: ?Sized + Write>(&mut self, w: &mut W, frag: &str) -> io::Result<()> {
        if !frag.contains(MARK) {
            return w.write_all(frag.as_bytes());
        }
        let mut it = frag.char_indices().peekable();
        let mut start = 0;
        while let Some((i, c)) = it.next() {
            if c != MARK {
                continue;
            }
            w.write_all(&frag.as_bytes()[start..i])?;
            let (j, next) = it.next().expect("marker without its pair");
            if next == MARK {
                w.write_all("\u{FDD0}".as_bytes())?;
            } else {
                let u = 0xD800 + (next as u32 - PUA0);
                write!(w, "\\u{:04x}", u)?;
            }
            start = j + next.len_utf8();
        }
        w.write_all(&frag.as_bytes()[start..])
    }
}

/// `JSON.stringify(v)`
pub fn to_compact(v: &Value) -> Vec<u8> {
    let mut out = Vec::new();
    let mut ser = serde_json::Serializer::with_formatter(&mut out, JsFmt(CompactFormatter));
    Js(v).serialize(&mut ser).unwrap();
    out
}

/// `JSON.stringify(v, null, 2)`
pub fn to_pretty(v: &Value) -> Vec<u8> {
    let mut out = Vec::new();
    let mut ser = serde_json::Serializer::with_formatter(&mut out, JsFmt(PrettyFormatter::with_indent(b"  ")));
    Js(v).serialize(&mut ser).unwrap();
    out
}

/// Length in UTF-16 code units, what JS `.length` says.
pub fn js_len(s: &str) -> usize {
    let mut n = 0;
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c == MARK {
            // MARK + its payload is one unit; a MARK with nothing marker-like after it is a literal U+FDD0
            if it.clone().next().is_some_and(|m| m == MARK || is_payload(m)) {
                it.next();
            }
            n += 1;
        } else {
            n += c.len_utf16();
        }
    }
    n
}

/// The character after a MARK that stands for a lone surrogate (`push_mark`).
fn is_payload(c: char) -> bool {
    (PUA0..PUA0 + 0x800).contains(&(c as u32))
}

/// Bytes Node would put on the wire for this string outside JSON (Buffer.from(s), res.end(s)):
/// a lone surrogate becomes U+FFFD.
pub fn to_wire(s: &str) -> String {
    if !s.contains(MARK) {
        return s.to_owned();
    }
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c == MARK {
            out.push(if it.next() == Some(MARK) { MARK } else { '\u{FFFD}' });
        } else {
            out.push(c);
        }
    }
    out
}

/// `s.slice(start, end)` in UTF-16 code units: a pair cut in half leaves a lone surrogate
/// (as a marker), exactly as JS does.
pub fn js_slice(s: &str, start: usize, end: usize) -> String {
    let mut units: Vec<u32> = Vec::new(); // code units, with MARK MARK kept as one unit 0xFDD0
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c == MARK {
            match it.clone().next() {
                Some(MARK) => {
                    it.next();
                    units.push(0xFDD0);
                }
                Some(n) if is_payload(n) => {
                    it.next();
                    units.push(0xD800 + (n as u32 - PUA0));
                }
                _ => units.push(0xFDD0), // an unpaired MARK is a literal U+FDD0 (the writer doubles it)
            }
        } else {
            let mut buf = [0u16; 2];
            units.extend(c.encode_utf16(&mut buf).iter().map(|&u| u as u32));
        }
    }
    let end = end.min(units.len());
    let units = &units[start.min(end)..end];
    let mut out = String::new();
    let mut i = 0;
    while i < units.len() {
        let u = units[i];
        if (0xD800..=0xDBFF).contains(&u) && i + 1 < units.len() && (0xDC00..=0xDFFF).contains(&units[i + 1]) {
            out.push(char::from_u32(0x10000 + ((u - 0xD800) << 10) + (units[i + 1] - 0xDC00)).unwrap());
            i += 2;
            continue;
        }
        if (0xD800..=0xDFFF).contains(&u) {
            push_mark(&mut out, u);
        } else if u == 0xFDD0 {
            out.push(MARK);
            out.push(MARK);
        } else {
            out.push(char::from_u32(u).unwrap());
        }
        i += 1;
    }
    out
}
