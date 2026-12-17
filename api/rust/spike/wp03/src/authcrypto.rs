//! Sessions, password hashes, sealed values and tagged hashes, compatible with server.js,
//! password.js, integrations/crypto.js, tokens.js, device-link.js, watch-relay.js, oauth.js.
use aes_gcm::aead::{Aead, KeyInit, Payload};
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use base64::Engine;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use unicode_normalization::UnicodeNormalization;

/// String.prototype.trim: JS WhiteSpace + LineTerminator. Not char::is_whitespace: JS trims
/// U+FEFF (a BOM a Windows editor leaves in ./data/secret) and keeps U+0085.
pub fn js_trim(s: &str) -> &str {
    s.trim_matches(|c: char| matches!(c, '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}'))
}

fn hmac(key: &[u8], data: &[u8]) -> [u8; 32] {
    let mut m = <Hmac<Sha256> as Mac>::new_from_slice(key).unwrap();
    m.update(data);
    m.finalize().into_bytes().into()
}

/// sign(payload): payload + '.' + base64url(HMAC-SHA256(SECRET as UTF-8, payload)).
pub fn sign(secret: &str, payload: &str) -> String {
    format!("{payload}.{}", URL_SAFE_NO_PAD.encode(hmac(secret.as_bytes(), payload.as_bytes())))
}

/// verifySig: split at the LAST '.', compare the mac TEXT in constant time (length leaks, as in Node).
pub fn verify_sig<'a>(secret: &str, token: &'a str) -> Option<&'a str> {
    let i = token.rfind('.')?;
    let (payload, mac) = (&token[..i], &token[i + 1..]);
    let expect = URL_SAFE_NO_PAD.encode(hmac(secret.as_bytes(), payload.as_bytes()));
    (mac.len() == expect.len() && bool::from(mac.as_bytes().ct_eq(expect.as_bytes()))).then_some(payload)
}

#[derive(Debug, PartialEq)]
pub struct Session<'a> {
    pub uid: &'a str,
    pub exp: f64,
    pub ver: Option<f64>, // None = field absent (version 0)
    pub kind: Option<&'a str>,
    pub at: Option<i64>,
}
/// The payload fields as sessionUser reads them (`+exp`, `Number(ver)`, `parseInt(at, 36) || null`).
pub fn parse_session(payload: &str) -> Session<'_> {
    let mut it = payload.split(':');
    let uid = it.next().unwrap_or("");
    let num = |s: &str| -> f64 { let t = js_trim(s); if t.is_empty() { 0.0 } else { t.parse().unwrap_or(f64::NAN) } };
    let exp = it.next().map(num).unwrap_or(f64::NAN);
    let ver = it.next().map(num);
    let kind = it.next().filter(|s| !s.is_empty());
    let at = it.next().and_then(|s| i64::from_str_radix(s, 36).ok()).filter(|&v| v != 0);
    Session { uid, exp, ver, kind, at }
}

// ---- password.js ----
pub fn nfkc(pw: &str) -> String {
    pw.nfkc().collect()
}
pub struct Phc {
    pub ln: u8,
    pub r: u32,
    pub p: u32,
    pub salt: Vec<u8>,
    pub key: Vec<u8>,
}
/// password.js parse(): same regex, same bounds.
pub fn parse_phc(s: &str) -> Option<Phc> {
    let rest = s.strip_prefix("$scrypt$v=1$ln=")?;
    let (params, rest) = rest.split_once('$')?;
    let (salt, key) = rest.split_once('$')?;
    let mut ps = params.split(',');
    let num = |x: Option<&str>, pre: &str| -> Option<u32> {
        let d = x?.strip_prefix(pre)?;
        (!d.is_empty() && d.len() <= 2 && d.bytes().all(|c| c.is_ascii_digit())).then(|| d.parse().unwrap())
    };
    let (ln, r, p) = (num(ps.next(), "")?, num(ps.next(), "r=")?, num(ps.next(), "p=")?);
    if ps.next().is_some() {
        return None;
    }
    let b64ok = |x: &str| {
        let t = x.trim_end_matches('=');
        !t.is_empty() && t.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'+' || c == b'/')
    };
    if !b64ok(salt) || !b64ok(key) {
        return None;
    }
    if !(10..=17).contains(&ln) || !(1..=16).contains(&r) || !(1..=16).contains(&p) || 128u64 * (1 << ln) * r as u64 > 256 * 1024 * 1024 {
        return None;
    }
    let dec = |x: &str| Some(crate::webauthn::b64u_dec(x)).filter(|v| !v.is_empty());
    let (salt, key) = (dec(salt)?, dec(key)?);
    if salt.len() < 8 || key.len() < 16 || key.len() > 128 {
        return None;
    }
    Some(Phc { ln: ln as u8, r, p, salt, key })
}
pub fn scrypt_raw(pw: &str, salt: &[u8], ln: u8, r: u32, p: u32, len: usize) -> Vec<u8> {
    let mut out = vec![0; len];
    // Params::new refuses len > 64 (password.js stores up to 128); the output slice sets the real length.
    scrypt::scrypt(pw.as_bytes(), salt, &scrypt::Params::new(ln, r, p, 32).unwrap(), &mut out).unwrap();
    out
}
pub fn hash_password(pw: &str, salt: &[u8; 16]) -> String {
    let key = scrypt_raw(&nfkc(pw), salt, 15, 8, 1, 32);
    format!("$scrypt$v=1$ln=15,r=8,p=1${}${}", STANDARD.encode(salt), STANDARD.encode(key))
}
pub fn verify_password(pw: &str, stored: &str) -> bool {
    let Some(h) = parse_phc(stored) else { return false }; // the real thing runs a dummy hash here
    let key = scrypt_raw(&nfkc(pw), &h.salt, h.ln, h.r, h.p, h.key.len());
    bool::from(key.ct_eq(&h.key))
}

// ---- integrations/crypto.js ----
pub fn derive_key(secret: &str) -> Option<[u8; 32]> {
    if secret.encode_utf16().count() < 16 {
        return None;
    }
    let mut k = [0u8; 32];
    hkdf::Hkdf::<Sha256>::new(Some(b"opengym-integrations"), secret.as_bytes()).expand(b"connections v1", &mut k).ok()?;
    Some(k)
}
fn b64u_lenient(s: &str) -> Vec<u8> {
    crate::webauthn::b64u_dec(s)
}
pub fn seal(key: &[u8; 32], plain: &str, aad: &str, iv: [u8; 12]) -> String {
    let c = aes_gcm::Aes256Gcm::new(key.into());
    let mut ct = c.encrypt((&iv).into(), Payload { msg: plain.as_bytes(), aad: aad.as_bytes() }).unwrap();
    let tag = ct.split_off(ct.len() - 16);
    format!("v1.{}.{}.{}", URL_SAFE_NO_PAD.encode(iv), URL_SAFE_NO_PAD.encode(tag), URL_SAFE_NO_PAD.encode(ct))
}
/// open(): null for anything that does not open. Stricter than Node in one way on purpose: the
/// tag must be 16 bytes (Node would take a truncated tag; Node never writes one).
pub fn open(key: &[u8; 32], sealed: &str, aad: &str) -> Option<String> {
    let mut parts = sealed.split('.');
    let (v, iv, tag, ct) = (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
    if v != "v1" || iv.is_empty() || tag.is_empty() {
        return None;
    }
    let (iv, tag, mut ct) = (b64u_lenient(iv), b64u_lenient(tag), b64u_lenient(ct));
    if iv.len() != 12 || tag.len() != 16 {
        return None;
    }
    ct.extend(tag);
    let c = aes_gcm::Aes256Gcm::new(key.into());
    let pt = c.decrypt(iv.as_slice().into(), Payload { msg: &ct, aad: aad.as_bytes() }).ok()?;
    Some(String::from_utf8_lossy(&pt).into_owned())
}

/// sha256(tag + value) as hex: tokens (opengym-token:), reset codes, device links, watch links, refresh tokens.
pub fn tag_hash(tag: &str, v: &str) -> String {
    Sha256::digest(format!("{tag}{v}")).iter().map(|b| format!("{b:02x}")).collect()
}
pub fn webhook_signature(secret: &str, body: &str, ts: u64) -> String {
    let mac = hmac(secret.as_bytes(), format!("{ts}.{body}").as_bytes());
    format!("t={ts},v1={}", mac.iter().map(|b| format!("{b:02x}")).collect::<String>())
}
