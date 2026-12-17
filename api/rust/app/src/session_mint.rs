//! Session tokens and cookies (A1): server.js `sign`, `makeSession`, `sessionCookie`, `clearCookie`.
//! Reading a token is `session.rs`; this makes them. Nothing calls it until the sign-in routes
//! (A2, A3) and `GET /api/me` arrive, so the unit tests carry the proof for now.
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use hmac::{Hmac, Mac};
use serde_json::Value;
use sha2::Sha256;

use crate::core_session::sv_of;

const MAX_EXP: f64 = 999_999_999_999_999.0;

/// What the minting reads from the environment: SESSION_DAYS, SESSION_SAMESITE and ORIGIN's scheme.
pub struct Mint {
    pub secret: String,
    pub secure: bool,
    pub days: f64,
    pub same_site: &'static str,
}

/// `Math.max(1, +(process.env.SESSION_DAYS || 90) || 90)`; `Number()`'s decimal and 0x/0o/0b forms.
/// shortcut: "Infinity" and the odd spellings JS Number accepts beyond these read as NaN (90 days).
pub fn session_days(v: Option<&str>) -> f64 {
    let n = match v.filter(|v| !v.is_empty()) {
        None => 90.0,
        Some(v) => js_number(v),
    };
    // -Infinity is truthy in JS and ends at 1; +Infinity is the documented shortcut (90)
    (if n == f64::NEG_INFINITY || (n.is_finite() && n != 0.0) { n } else { 90.0 }).max(1.0)
}

pub(crate) fn js_number(v: &str) -> f64 {
    let t = crate::session::js_trim(v);
    if t.is_empty() {
        return 0.0;
    }
    if t == "-Infinity" {
        return f64::NEG_INFINITY; // max(1, -Infinity) is 1 in Node too
    }
    // a sign after the prefix ("0x+10") is NaN in JS, which from_str_radix would accept
    let radix = |p: &str, r| t.get(..2).filter(|x| x.eq_ignore_ascii_case(p)).and_then(|_| Some(&t[2..]).filter(|d| d.bytes().all(|c| c.is_ascii_alphanumeric())).and_then(|d| u128::from_str_radix(d, r).ok())).map(|n| n as f64);
    if let Some(n) = radix("0x", 16).or_else(|| radix("0o", 8)).or_else(|| radix("0b", 2)) {
        return n;
    }
    let b = t.as_bytes();
    let body = if matches!(b[0], b'+' | b'-') { &t[1..] } else { t };
    let ok = !body.is_empty()
        && body.bytes().all(|c| c.is_ascii_digit() || matches!(c, b'.' | b'e' | b'E' | b'+' | b'-'))
        && body.bytes().next().is_some_and(|c| c.is_ascii_digit() || c == b'.')
        && body != ".";
    if ok { t.parse::<f64>().unwrap_or(f64::NAN) } else { f64::NAN }
}

impl Mint {
    pub fn from_env(secret: &str, secure: bool) -> Mint {
        let same_site = if std::env::var("SESSION_SAMESITE").is_ok_and(|v| v.eq_ignore_ascii_case("strict")) { "Strict" } else { "Lax" };
        Mint { secret: secret.to_owned(), secure, days: session_days(std::env::var("SESSION_DAYS").ok().as_deref()), same_site }
    }

    /// `sign`: payload + '.' + base64url HMAC-SHA256.
    pub fn sign(&self, payload: &str) -> String {
        let mut m = <Hmac<Sha256> as Mac>::new_from_slice(self.secret.as_bytes()).expect("hmac takes any key length");
        m.update(payload.as_bytes());
        format!("{payload}.{}", URL_SAFE_NO_PAD.encode(m.finalize().into_bytes()))
    }

    /// `makeSession(user, kind, at)`: `<uid>:<expiry>:<sv>:<kind>[:<at base 36>]`; `b` is a paired
    /// phone's bearer, `c` a browser's cookie. `at` is when a provider signed the person in (ms).
    pub fn make_session(&self, user: &Value, kind: &str, at: Option<f64>, now_ms: f64) -> String {
        // an integer of at most 15 digits, which is what session::claim reads (Node writes the raw
        // float; a sub-millisecond or past-year-30000 difference is not worth a token claim() cannot read)
        let exp = (now_ms + self.days * 86_400_000.0).floor().min(MAX_EXP);
        let uid = user.get("id").and_then(Value::as_str).unwrap_or("");
        let at = at.filter(|a| *a != 0.0 && !a.is_nan()).map(|a| format!(":{}{}", if a.floor() < 0.0 { "-" } else { "" }, base36(a.floor().abs() as u64))).unwrap_or_default();
        self.sign(&format!("{uid}:{exp}:{}:{kind}{at}", sv_of(user), exp = exp))
    }

    fn attrs(&self) -> String {
        format!("HttpOnly;{} SameSite={}", if self.secure { " Secure;" } else { "" }, self.same_site)
    }

    fn cookie_name(&self) -> &'static str {
        if self.secure { "__Host-gymsid" } else { "gymsid" }
    }

    fn expire(&self, name: &str) -> String {
        format!("{name}=; Path=/; Max-Age=0; {}", self.attrs())
    }

    /// `sessionCookie(user, at)`: the new cookie, and on a secure instance the retirement of the
    /// pre-upgrade unprefixed one, so nobody keeps a shadowing copy beside the new session.
    pub fn session_cookie(&self, user: &Value, at: Option<f64>, now_ms: f64) -> Vec<String> {
        let fresh = format!("{}={}; Path=/; Max-Age={}; {}", self.cookie_name(), self.make_session(user, "c", at, now_ms), self.days * 86400.0, self.attrs());
        if self.secure { vec![fresh, self.expire("gymsid")] } else { vec![fresh] }
    }

    /// `clearCookie`.
    pub fn clear_cookie(&self) -> Vec<String> {
        if self.secure { vec![self.expire("__Host-gymsid"), self.expire("gymsid")] } else { vec![self.expire("gymsid")] }
    }
}

fn base36(mut n: u64) -> String {
    if n == 0 {
        return "0".into();
    }
    let mut out = Vec::new();
    while n > 0 {
        out.push(b"0123456789abcdefghijklmnopqrstuvwxyz"[(n % 36) as usize]);
        n /= 36;
    }
    out.reverse();
    String::from_utf8(out).expect("ascii")
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod tests {
    use super::*;
    use serde_json::json;

    const SECRET: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    fn mint(secure: bool) -> Mint {
        Mint { secret: SECRET.into(), secure, days: 90.0, same_site: "Lax" }
    }

    #[test]
    fn sign_matches_a_token_node_made() {
        assert_eq!(mint(false).sign("u1:5000:0"), "u1:5000:0.jQ29hFH5el1ahYtQ-uHZPBgX5z8_6rv-_tzGoLaxS3E");
    }

    #[test]
    fn a_minted_token_reads_back_through_session_rs() {
        let m = mint(false);
        let tok = m.make_session(&json!({"id": "u1", "sv": 3}), "b", Some(1_700_000_000_000.0), 1000.0);
        assert!(tok.starts_with("u1:7776001000:3:b:"), "{tok}");
        let h = {
            let mut h = axum::http::HeaderMap::new();
            h.insert("authorization", format!("Bearer {tok}").parse().unwrap());
            h
        };
        assert_eq!(crate::session::claim(&h, SECRET, false, 2000.0), crate::session::Claim::Token { uid: "u1".into(), ver: 3.0 });
        assert_eq!(base36(1_700_000_000_000), "loyw3v28");
        assert!(m.make_session(&json!({"id": "u2"}), "c", None, 0.0).starts_with("u2:7776000000:0:c."));
    }

    #[test]
    fn cookies_carry_node_s_attributes() {
        let u = json!({"id": "u1"});
        assert_eq!(mint(false).session_cookie(&u, None, 0.0).len(), 1);
        assert_eq!(
            mint(false).session_cookie(&u, None, 0.0)[0],
            format!("gymsid={}; Path=/; Max-Age=7776000; HttpOnly; SameSite=Lax", mint(false).make_session(&u, "c", None, 0.0))
        );
        let s = mint(true).session_cookie(&u, None, 0.0);
        assert!(s[0].starts_with("__Host-gymsid=") && s[0].ends_with("; HttpOnly; Secure; SameSite=Lax"), "{s:?}");
        assert_eq!(s[1], "gymsid=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
        assert_eq!(mint(true).clear_cookie(), vec!["__Host-gymsid=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax", "gymsid=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax"]);
        assert_eq!(mint(false).clear_cookie(), vec!["gymsid=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax"]);
    }

    /// The right-hand sides were computed by running Node's own `Math.max(1, +(v || 90) || 90)`.
    #[test]
    fn session_days_reads_like_js() {
        for (v, want) in [
            ("", 90.0),
            ("30", 30.0),
            (" 7 ", 7.0),
            ("0", 90.0),
            ("abc", 90.0),
            ("0.5", 1.0),
            ("-3", 1.0),
            ("1e2", 100.0),
            ("0x10", 16.0),
            ("0X1f", 31.0),
            ("0x+10", 90.0),
            ("0x-1", 90.0),
            ("0x", 90.0),
            ("0b101", 5.0),
            ("0o17", 15.0),
            ("0b2", 90.0),
            ("-Infinity", 1.0),
            ("Infinity", 90.0), // the documented shortcut: Node says Infinity
            ("+Infinity", 90.0), // the documented shortcut: Node says Infinity
            ("1e400", 90.0), // the documented shortcut: Node says Infinity
            ("  ", 90.0),
            ("1.5", 1.5),
            (".5", 1.0),
            ("5.", 5.0),
            ("1e", 90.0),
            ("e5", 90.0),
            ("--1", 90.0),
            ("1-1", 90.0),
            ("+7", 7.0),
            ("-0", 90.0),
            ("0x1g", 90.0),
            ("1_0", 90.0),
            ("١٢", 90.0),
            ("12abc", 90.0),
            ("1e2.5", 90.0),
            ("0.0000001", 1.0),
            ("1e-3", 1.0),
            ("9007199254740993", 9007199254740992.0),
            ("0xFFFFFFFFFFFFFFFFF", 295147905179352830000.0),
            ("\t12\n", 12.0),
            (" 12", 12.0),
            ("﻿12", 12.0),
        ] {
            assert_eq!(session_days(Some(v)).to_bits(), f64::to_bits(want), "{v:?}");
        }
        assert_eq!(session_days(None), 90.0);
    }

    #[test]
    fn a_minted_exp_is_always_an_integer_claim_can_read() {
        let u = json!({"id": "u1"});
        for days in [90.0, 1e8, 1.0000001, 1e300, 1.5] {
            let m = Mint { days, ..mint(false) };
            let tok = m.make_session(&u, "b", None, 1_700_000_000_000.0);
            let mut h = axum::http::HeaderMap::new();
            h.insert("authorization", format!("Bearer {tok}").parse().unwrap());
            assert_eq!(crate::session::claim(&h, SECRET, false, 1000.0), crate::session::Claim::Token { uid: "u1".into(), ver: 0.0 }, "days {days}: {tok}");
        }
    }

    #[test]
    fn at_is_written_like_node() {
        let u = json!({"id": "u1"});
        let m = mint(false);
        let end = |at| m.make_session(&u, "c", at, 0.0).rsplit_once('.').unwrap().0.split(':').skip(4).collect::<Vec<_>>().join(":");
        assert_eq!((end(None), end(Some(f64::NAN)), end(Some(0.0))), (String::new(), String::new(), String::new()));
        assert_eq!((end(Some(35.7)), end(Some(-1.5)), end(Some(-36.0))), ("z".to_owned(), "-2".to_owned(), "-10".to_owned()));
    }
}
