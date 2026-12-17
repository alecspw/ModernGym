//! The session behind a request, verified exactly as server.js `sessionOf`/`sessionUser` do
//! (cookie names, duplicate handling, HMAC, expiry, `sv`, disabled). Anything this does not
//! model byte for byte is `Verdict::Unsure`: the caller then proxies to Node, which decides.
use axum::http::HeaderMap;
use axum::http::header::{AUTHORIZATION, COOKIE};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use hmac::{Hmac, Mac};
use sha2::Sha256;
use subtle::ConstantTimeEq;

/// String.prototype.trim: JS WhiteSpace + LineTerminator. Not char::is_whitespace: JS trims
/// U+FEFF (a BOM a Windows editor leaves in ./data/secret) and keeps U+0085.
pub fn js_trim(s: &str) -> &str {
    s.trim_matches(|c: char| {
        matches!(c, '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
    })
}

/// verifySig: split at the LAST '.', compare the mac TEXT in constant time (length leaks, as in Node).
pub fn verify_sig<'a>(secret: &str, token: &'a str) -> Option<&'a str> {
    let i = token.rfind('.')?;
    let (payload, mac) = (&token[..i], &token[i + 1..]);
    let mut m = <Hmac<Sha256> as Mac>::new_from_slice(secret.as_bytes()).ok()?;
    m.update(payload.as_bytes());
    let expect = URL_SAFE_NO_PAD.encode(m.finalize().into_bytes());
    (mac.len() == expect.len() && bool::from(mac.as_bytes().ct_eq(expect.as_bytes()))).then_some(payload)
}

/// A token signed the way `sign` does, for the tests of the modules that read one.
#[cfg(test)]
pub fn sign_for_tests(secret: &str, payload: &str) -> String {
    let mut m = <Hmac<Sha256> as Mac>::new_from_slice(secret.as_bytes()).unwrap();
    m.update(payload.as_bytes());
    format!("{payload}.{}", URL_SAFE_NO_PAD.encode(m.finalize().into_bytes()))
}

/// The cookie name(s) in the order cookieToken tries them.
fn names(secure: bool) -> &'static [&'static str] {
    if secure { &["__Host-gymsid", "gymsid"] } else { &["gymsid"] }
}

/// cookieToken: for the first name that appears, its value, or None when two copies differ.
/// `Err` = a header Rust will not interpret (not visible ASCII).
pub(crate) fn cookie_token(headers: &HeaderMap, secure: bool) -> Result<Option<String>, ()> {
    let mut all = Vec::new(); // Node joins repeated Cookie headers with "; "
    for v in headers.get_all(COOKIE) {
        all.push(v.to_str().map_err(|_| ())?);
    }
    let all = all.join("; ");
    for name in names(secure) {
        let mut vals = Vec::new();
        for c in all.split(';') {
            let Some(i) = c.find('=') else { continue };
            if js_trim(&c[..i]) == *name {
                vals.push(js_trim(&c[i + 1..]));
            }
        }
        if vals.is_empty() {
            continue;
        }
        return Ok(if vals.iter().any(|v| *v != vals[0]) { None } else { Some(vals[0].to_owned()) });
    }
    Ok(None)
}

/// What the credentials of a request say, before any user is looked up.
#[derive(Debug, PartialEq)]
pub enum Claim {
    /// No token, a bad signature or an expired token: Node answers "not signed in".
    Anonymous,
    /// A signed, unexpired token for this user at this `sv`.
    Token { uid: String, ver: f64 },
    /// Signed, but in a shape this module does not model: ask Node.
    Unsure,
}

/// The token (cookie first, then `Authorization: Bearer`) and what it claims at `now_ms`.
pub fn claim(headers: &HeaderMap, secret: &str, secure: bool, now_ms: f64) -> Claim {
    let Ok(cookie) = cookie_token(headers, secure) else { return Claim::Unsure };
    let tok = match cookie.filter(|c| !c.is_empty()) {
        Some(c) => c,
        None => match headers.get(AUTHORIZATION) {
            // an Authorization header: Node keeps the first of duplicates, as get() does
            Some(v) => match v.to_str() {
                Ok(a) => match a.strip_prefix("Bearer ") {
                    Some(t) => js_trim(t).to_owned(),
                    None => return Claim::Anonymous,
                },
                Err(_) => return Claim::Unsure,
            },
            None => return Claim::Anonymous,
        },
    };
    if tok.is_empty() {
        return Claim::Anonymous;
    }
    let Some(payload) = verify_sig(secret, &tok) else { return Claim::Anonymous };
    let mut it = payload.split(':');
    let (uid, exp, ver) = (it.next().unwrap_or(""), it.next(), it.next());
    if uid.is_empty() {
        return Claim::Anonymous;
    }
    // makeSession writes digits; any other spelling goes through JS Number() semantics: ask Node.
    let digits = |s: &str| !s.is_empty() && s.len() <= 15 && s.bytes().all(|c| c.is_ascii_digit());
    let (exp, ver) = (exp.unwrap_or(""), ver.unwrap_or("0"));
    if !digits(exp) || !digits(ver) {
        return Claim::Unsure;
    }
    if exp.parse::<f64>().unwrap() < now_ms {
        return Claim::Anonymous;
    }
    Claim::Token { uid: uid.to_owned(), ver: ver.parse().unwrap() }
}

#[cfg(test)]
mod tests {
    use super::*;

    // made by server.js sign(): HMAC-SHA256 of the payload under SECRET, base64url
    const SECRET: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    fn tok(payload: &str) -> String {
        let mut m = <Hmac<Sha256> as Mac>::new_from_slice(SECRET.as_bytes()).unwrap();
        m.update(payload.as_bytes());
        format!("{payload}.{}", URL_SAFE_NO_PAD.encode(m.finalize().into_bytes()))
    }
    fn h(pairs: &[(&str, &str)]) -> HeaderMap {
        let mut m = HeaderMap::new();
        for (k, v) in pairs {
            m.append(axum::http::HeaderName::from_bytes(k.as_bytes()).unwrap(), v.parse().unwrap());
        }
        m
    }
    const NOW: f64 = 1_000.0;

    #[test]
    fn known_node_signature_verifies() {
        assert_eq!(verify_sig(SECRET, "u1:5000:0.jQ29hFH5el1ahYtQ-uHZPBgX5z8_6rv-_tzGoLaxS3E"), Some("u1:5000:0"));
        assert_eq!(verify_sig(SECRET, &tok("u1:5000:0")), Some("u1:5000:0"));
        assert_eq!(verify_sig(SECRET, "u1:5000:0.AAAA"), None);
        assert_eq!(verify_sig(SECRET, "nodot"), None);
    }

    #[test]
    fn cookie_wins_then_bearer_and_duplicates_refuse() {
        let t = tok("u1:5000:0:c");
        let ok = Claim::Token { uid: "u1".into(), ver: 0.0 };
        assert_eq!(claim(&h(&[("cookie", &format!("a=b; gymsid={t}"))]), SECRET, false, NOW), ok);
        assert_eq!(claim(&h(&[("authorization", &format!("Bearer  {t} "))]), SECRET, false, NOW), ok);
        // two different values under one name: refused, and a bearer next to them is used
        let two = format!("gymsid={t}; gymsid=x");
        assert_eq!(claim(&h(&[("cookie", &two)]), SECRET, false, NOW), Claim::Anonymous);
        assert_eq!(claim(&h(&[("cookie", &two), ("authorization", &format!("Bearer {t}"))]), SECRET, false, NOW), ok);
        // equal copies are fine; repeated Cookie headers join like Node's
        assert_eq!(claim(&h(&[("cookie", &format!("gymsid={t}")), ("cookie", &format!("gymsid={t}"))]), SECRET, false, NOW), ok);
        // an empty cookie value falls through to the bearer
        assert_eq!(claim(&h(&[("cookie", "gymsid="), ("authorization", &format!("Bearer {t}"))]), SECRET, false, NOW), ok);
    }

    #[test]
    fn secure_instances_read_host_prefixed_first() {
        let (a, b) = (tok("u1:5000:0"), tok("u2:5000:0"));
        let c = h(&[("cookie", &format!("gymsid={a}; __Host-gymsid={b}"))]);
        assert_eq!(claim(&c, SECRET, true, NOW), Claim::Token { uid: "u2".into(), ver: 0.0 });
        assert_eq!(claim(&c, SECRET, false, NOW), Claim::Token { uid: "u1".into(), ver: 0.0 });
    }

    #[test]
    fn expiry_version_and_oddities() {
        let cookie = |p: &str| h(&[("cookie", &format!("gymsid={}", tok(p)))]);
        assert_eq!(claim(&cookie("u1:999:0"), SECRET, false, NOW), Claim::Anonymous);
        assert_eq!(claim(&cookie("u1:5000"), SECRET, false, NOW), Claim::Token { uid: "u1".into(), ver: 0.0 });
        assert_eq!(claim(&cookie("u1:5000:3:b"), SECRET, false, NOW), Claim::Token { uid: "u1".into(), ver: 3.0 });
        assert_eq!(claim(&cookie(":5000:0"), SECRET, false, NOW), Claim::Anonymous);
        assert_eq!(claim(&cookie("u1:5e3:0"), SECRET, false, NOW), Claim::Unsure);
        assert_eq!(claim(&cookie("u1:5000:0x1"), SECRET, false, NOW), Claim::Unsure);
        assert_eq!(claim(&h(&[]), SECRET, false, NOW), Claim::Anonymous);
        assert_eq!(claim(&h(&[("authorization", "Basic x")]), SECRET, false, NOW), Claim::Anonymous);
    }
}
