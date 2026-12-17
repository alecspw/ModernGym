//! The subset of @levischuck/tiny-cbor 0.2.11 that @simplewebauthn uses: decodeFirst and encode.
//! Bug-compatible where it moves a pointer: simplewebauthn advances through authData by the
//! RE-ENCODED length of each item, and stores the re-encoded COSE key in db.creds.
#[derive(Debug, Clone, PartialEq)]
pub enum C {
    Int(i64), // JS number, within ±MAX_SAFE_INTEGER
    Bytes(Vec<u8>),
    Text(String, usize), // text, and its UTF-16 length (tiny-cbor writes that as the byte length)
    Array(Vec<C>),
    Map(Vec<(C, C)>),
    Tag(u64, Box<C>),
    Bool(bool),
    Null,
    Undefined,
    Float(f64),
}

impl C {
    pub fn get_int(&self, k: i64) -> Option<&C> {
        match self {
            C::Map(m) => m.iter().find(|(kk, _)| *kk == C::Int(k)).map(|(_, v)| v),
            _ => None,
        }
    }
    pub fn get_text(&self, k: &str) -> Option<&C> {
        match self {
            C::Map(m) => m.iter().find(|(kk, _)| matches!(kk, C::Text(t, _) if t == k)).map(|(_, v)| v),
            _ => None,
        }
    }
}

const MAX_SAFE: u64 = 9_007_199_254_740_991;
type R<T> = Result<T, String>;

fn length(d: &[u8], arg: u8, i: usize) -> R<(u64, usize)> {
    if arg < 24 {
        return Ok((arg as u64, 1));
    }
    let rem = d.len() as i64 - i as i64 - 1;
    let at = |n: usize| -> u64 { d[i + 1..i + 1 + n].iter().fold(0u64, |a, &b| (a << 8) | b as u64) };
    let (v, n) = match arg {
        24 if rem > 0 => (at(1), 2),
        25 if rem > 1 => (at(2), 3),
        26 if rem > 3 => (at(4), 5),
        27 if rem > 7 => {
            let v = at(8);
            if (24..=MAX_SAFE).contains(&v) {
                return Ok((v, 9));
            }
            (0, 0)
        }
        _ => (0, 0),
    };
    if v >= 24 {
        Ok((v, n))
    } else {
        Err("Length not supported or not well formed".into())
    }
}

fn next(d: &[u8], i: usize) -> R<(C, usize)> {
    if i >= d.len() {
        return Err("CBOR stream ended before tag value".into());
    }
    let (major, arg) = (d[i] >> 5, d[i] & 0x1f);
    match major {
        0 => length(d, arg, i).map(|(v, n)| (C::Int(v as i64), n)),
        1 => length(d, arg, i).map(|(v, n)| (C::Int(-(v as i64) - 1), n)),
        2 | 3 => {
            let (len, n) = length(d, arg, i)?;
            let s = (i + n).min(d.len());
            let e = (i + n).saturating_add(len as usize).min(d.len()); // ArrayBuffer#slice clamps
            let bytes = d[s..e].to_vec();
            let used = n + len as usize;
            if major == 2 {
                Ok((C::Bytes(bytes), used))
            } else {
                let t = String::from_utf8_lossy(&bytes).into_owned(); // TextDecoder replaces
                let u16len = t.encode_utf16().count();
                Ok((C::Text(t, u16len), used))
            }
        }
        4 => {
            if arg == 0 {
                return Ok((C::Array(vec![]), 1));
            }
            let (len, n) = length(d, arg, i)?;
            let mut used = n;
            let mut out = vec![];
            for _ in 0..len {
                if d.len() as i64 - i as i64 - used as i64 <= 0 {
                    return Err("array is not supported or well formed".into());
                }
                let (v, c) = next(d, i + used)?;
                out.push(v);
                used += c;
            }
            Ok((C::Array(out), used))
        }
        5 => {
            const E: &str = "Map is not supported or well formed";
            if arg == 0 {
                return Ok((C::Map(vec![]), 1));
            }
            let (len, n) = length(d, arg, i)?;
            let mut used = n;
            let mut out: Vec<(C, C)> = vec![];
            for _ in 0..len {
                let mut rem = d.len() as i64 - i as i64 - used as i64;
                if rem <= 0 {
                    return Err(E.into());
                }
                let (k, kc) = next(d, i + used)?;
                used += kc;
                rem -= kc as i64;
                if rem <= 0 || !matches!(k, C::Int(_) | C::Text(..) | C::Float(_)) {
                    return Err(E.into());
                }
                if out.iter().any(|(kk, _)| same_key(kk, &k)) {
                    return Err(E.into());
                }
                let (v, vc) = next(d, i + used)?;
                used += vc;
                out.push((k, v));
            }
            Ok((C::Map(out), used))
        }
        6 => {
            let (tag, n) = length(d, arg, i)?;
            let (v, c) = next(d, i + n)?;
            Ok((C::Tag(tag, Box::new(v)), n + c))
        }
        _ => match arg {
            20 => Ok((C::Bool(false), 1)),
            21 => Ok((C::Bool(true), 1)),
            22 => Ok((C::Null, 1)),
            23 => Ok((C::Undefined, 1)),
            25 => Err(if d.len() < i + 3 { "CBOR stream ended before end of Float 16" } else { "Float16 data is unsupported" }.into()),
            26 if d.len() >= i + 5 => Ok((C::Float(f32::from_be_bytes(d[i + 1..i + 5].try_into().unwrap()) as f64), 5)),
            26 => Err("CBOR stream ended before end of Float 32".into()),
            27 if d.len() >= i + 9 => Ok((C::Float(f64::from_be_bytes(d[i + 1..i + 9].try_into().unwrap())), 9)),
            27 => Err("CBOR stream ended before end of Float 64".into()),
            _ => Err(format!("Unsupported or not well formed at {i}")),
        },
    }
}

fn same_key(a: &C, b: &C) -> bool {
    match (a, b) {
        (C::Int(x), C::Float(y)) | (C::Float(y), C::Int(x)) => *x as f64 == *y,
        _ => a == b,
    }
}

/// isoCBOR.decodeFirst: the first item; whatever follows is ignored.
pub fn decode_first(d: &[u8]) -> R<C> {
    next(d, 0).map(|(v, _)| v)
}

fn head(out: &mut Vec<u8>, major: u8, v: u64) {
    let m = major << 5;
    match v {
        0..=23 => out.push(m | v as u8),
        24..=0xff => out.extend([m | 24, v as u8]),
        0x100..=0xffff => {
            out.push(m | 25);
            out.extend((v as u16).to_be_bytes())
        }
        0x1_0000..=0xffff_ffff => {
            out.push(m | 26);
            out.extend((v as u32).to_be_bytes())
        }
        _ => {
            out.push(m | 27);
            out.extend(v.to_be_bytes())
        }
    }
}

pub fn encode(c: &C, out: &mut Vec<u8>) {
    match c {
        C::Int(v) if *v < 0 => head(out, 1, (-(*v) - 1) as u64),
        C::Int(v) => head(out, 0, *v as u64),
        C::Bytes(b) => {
            head(out, 2, b.len() as u64);
            out.extend(b)
        }
        C::Text(t, u16len) => {
            head(out, 3, *u16len as u64);
            out.extend(t.as_bytes())
        }
        C::Array(a) => {
            head(out, 4, a.len() as u64);
            a.iter().for_each(|x| encode(x, out))
        }
        C::Map(m) => {
            head(out, 5, m.len() as u64);
            for (k, v) in m {
                encode(k, out);
                encode(v, out)
            }
        }
        C::Tag(t, v) => {
            head(out, 6, *t);
            encode(v, out)
        }
        C::Bool(b) => out.push(if *b { 0xf5 } else { 0xf4 }),
        C::Null => out.push(0xf6),
        C::Undefined => out.push(0xf7),
        C::Float(f) => {
            if f.fract() == 0.0 && f.abs() <= MAX_SAFE as f64 {
                // Number.isSafeInteger: a float that is an integer is written as one
                return encode(&C::Int(*f as i64), out);
            }
            if (*f as f32) as f64 == *f || !f.is_finite() {
                out.push(0xfa);
                out.extend((*f as f32).to_be_bytes())
            } else {
                out.push(0xfb);
                out.extend(f.to_be_bytes())
            }
        }
    }
}

pub fn reencode(c: &C) -> Vec<u8> {
    let mut v = vec![];
    encode(c, &mut v);
    v
}
