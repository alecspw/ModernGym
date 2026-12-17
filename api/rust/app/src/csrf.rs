//! CSRF (A1): server.js `csrfOk`, `bearerAuthenticates` and the refusal at :3827, with the three route
//! sets copied verbatim with their comments. Sec-Fetch-Site first, then the Origin header against ORIGIN.
use axum::extract::Request;
use axum::http::HeaderMap;
use axum::response::Response;
use serde_json::{Map, Value};

use crate::core::Shared;
use crate::rate_limit::header;
use crate::session::{self, Claim, js_trim};

// pair/redeem is the one exemption, and it has to be: the paired app calls it from its own
// WebView origin, which is never ORIGIN. It is not a hole. The pairing code in the body is the
// credential, and the answer sets no cookie: the token comes back in the body, which a
// cross-site form or a no-cors fetch cannot read.
//
// The password routes are deliberately NOT exempt. A name and a password are a credential too,
// but one a hostile page can know — its own — so an exempt POST /api/login/password would let
// any site sign a visitor into the attacker's account and collect what they log (login CSRF).
// The watch relay's two routes for the watch are the same kind: the code in the body, or a watch
// token in the Authorization header, which no browser attaches on its own.
// The phone's OIDC redeem is the same kind as pair/redeem: a one-time code and the verifier only
// the app holds, in the body; the token comes back in the body, never as a cookie.
// A scoped token's write (tokens.js) is the same kind as the watch's: the token in the
// Authorization header is the only credential the route reads, and no browser attaches one.
// The connector's OAuth registration and token exchange (oauth.js) are called by the assistant's
// own server: the code and verifier in the body are the credential, and no cookie is read.
const CSRF_EXEMPT: [&str; 8] = [
    "POST /api/oauth/register", "POST /api/oauth/token", "POST /api/oauth/revoke", "POST /api/pair/redeem",
    "POST /api/watch/redeem", "POST /api/watch/box", "POST /api/oidc/app/redeem", "PUT /api/token/data",
];
// The routes that answer to the credential in the body and never to a Bearer. No Bearer is the
// credential that acts there, so none buys the shortcut below: any valid token would do, the
// attacker's own included.
const PASSKEY_ROUTES: [&str; 4] = [
    "POST /api/register/options", "POST /api/register/verify",
    "POST /api/login/options", "POST /api/login/verify",
];
// The other ways in are the same kind of route: the name and password, the reset code or the
// device code in the body is the credential, never a Bearer.
const SIGN_IN_ROUTES: [&str; 5] = [
    "POST /api/login/password", "POST /api/register/password", "POST /api/login/password-reset",
    "POST /api/device-link/options", "POST /api/device-link/verify",
];

/// `a.replace(/\/+$/, '') === b.replace(/\/+$/, '')`
fn origins_match(a: &str, b: &str) -> bool {
    a.trim_end_matches('/') == b.trim_end_matches('/')
}

fn bearer(h: &HeaderMap) -> bool {
    h.get(axum::http::header::AUTHORIZATION).is_some_and(|v| v.as_bytes().starts_with(b"Bearer "))
}

/// server.js `cookieToken` on the Cookie header as Node hands it over: repeated headers joined with
/// "; ", bytes read as latin1. For the first of the cookie names that appears, its value, or `None`
/// when two copies differ. Not `session::cookie_token`, which refuses any non-ASCII header: a stray
/// non-ASCII cookie of another name must not decide this.
fn cookie_token(h: &HeaderMap, secure: bool) -> Option<String> {
    let all = h.get_all(axum::http::header::COOKIE).iter().map(|v| v.as_bytes().iter().map(|&b| b as char).collect::<String>()).collect::<Vec<_>>().join("; ");
    for name in if secure { &["__Host-gymsid", "gymsid"][..] } else { &["gymsid"][..] } {
        let vals: Vec<&str> = all.split(';').filter_map(|c| c.find('=').filter(|&i| js_trim(&c[..i]) == *name).map(|i| js_trim(&c[i + 1..]))).collect();
        if vals.is_empty() {
            continue;
        }
        return if vals.iter().any(|v| *v != vals[0]) { None } else { Some(vals[0].to_owned()) };
    }
    None
}

/// A session cookie that is there (truthy in JS: present, agreed on and not empty).
fn has_cookie(h: &HeaderMap, secure: bool) -> bool {
    cookie_token(h, secure).is_some_and(|c| !c.is_empty())
}

/// Whether a Bearer is the credential that would act on this request: it verifies, and no session
/// cookie sits beside it (readSession takes the cookie first, so a cookie is what would act then).
/// A token in a shape `session::claim` does not model (`Unsure`) counts as not authenticating: the
/// refusing side, and only a signed token of an odd spelling can be one.
fn bearer_authenticates(sh: &Shared, h: &HeaderMap) -> bool {
    if !bearer(h) || has_cookie(h, sh.cfg.secure) {
        return false;
    }
    // no cookie token acts here, so the bearer is read alone (session::claim would refuse a stray
    // non-ASCII cookie of another name)
    let mut alone = h.clone();
    alone.remove(axum::http::header::COOKIE);
    match session::claim(&alone, &sh.files.secret, sh.cfg.secure, crate::rate_limit::now_ms()) {
        Claim::Token { uid, ver } => sh.with_core(|c| crate::core_session::session_user(&c.db, &uid, ver).is_some()),
        _ => false,
    }
}
fn csrf_ok(sh: &Shared, req: &Request, key: &str) -> bool {
    let m = req.method().as_str();
    if m == "GET" || m == "HEAD" || m == "OPTIONS" {
        return true;
    }
    if CSRF_EXEMPT.contains(&key) {
        return true;
    }
    // The paired mobile app authenticates with a Bearer token. A browser never attaches one on its
    // own, so there is no ambient authority for a hostile page to borrow and no origin to check.
    // That holds only when the Bearer is the credential that acts, so it has to authenticate by
    // itself: a header that merely starts with "Bearer " used to switch the check off, and then
    // readSession acted on the session cookie next to it — safe only because the CORS preflight
    // never allows credentials. And it buys nothing on the sign-in routes, where the body carries
    // the credential and a Bearer never is.
    if !PASSKEY_ROUTES.contains(&key) && !SIGN_IN_ROUTES.contains(&key) && bearer_authenticates(sh, req.headers()) {
        return true;
    }
    // Sec-Fetch-Site is set by the browser itself and no page can forge it, and it states exactly
    // the property wanted here — more precisely than comparing origins can. 'same-origin' is the
    // app talking to its own backend; a hostile page reports 'cross-site'; a sibling subdomain,
    // the case SameSite=Lax misses entirely, reports 'same-site'. It is also what keeps the Vite
    // dev server working, where the page is on another port and its Origin is legitimately not
    // ORIGIN. Absent on older Safari and on proxies that strip it, hence the fallback below.
    let site = header(req.headers(), "sec-fetch-site");
    if !site.is_empty() {
        return site == "same-origin" || site == "none";
    }
    // No Origin header at all means no browser sent this — curl, a script, a monitoring check.
    // Browsers put an Origin on every state-changing request and a page cannot suppress it, so the
    // forgery this exists to stop always carries one.
    let origin_h = header(req.headers(), "origin");
    if origin_h.is_empty() {
        return true;
    }
    origins_match(&origin_h, &sh.cfg.origin)
}

/// server.js `csrfOk` and, when it says no, the refusal: `Some(answer)` refuses the request.
pub fn check(sh: &Shared, req: &Request, key: &str) -> Option<Response> {
    if csrf_ok(sh, req, key) {
        return None;
    }
    // A Bearer that does not verify and no cookie beside it: nothing ambient is in play, the caller
    // is simply not signed in. That is the paired app once its token is revoked or expired, and it
    // needs the 401 to know it, not a 403 and a log line that blames ORIGIN.
    let h = req.headers();
    if bearer(h) && !has_cookie(h, sh.cfg.secure) && !bearer_authenticates(sh, h) {
        return Some(crate::body::error_response(401, "not signed in"));
    }
    // Logged, not audited: reachable without a session. The answer carries ORIGIN too: it is no
    // secret, and a hostile page cannot read a response CORS never allowed it.
    eprintln!("{}", origin_hint(key, h.get("origin").map(|_| header(h, "origin")), &sh.cfg.origin, &header(h, "sec-fetch-site")));
    let mut o = Map::new();
    o.insert("error".into(), "cross-origin request refused".into());
    o.insert("code".into(), "origin-mismatch".into());
    o.insert("expected".into(), sh.cfg.origin.as_str().into());
    Some(crate::body::json(403, &Value::Object(o)))
}

fn js_string(s: &str) -> String {
    String::from_utf8(jsjson::to_compact(&Value::String(s.to_owned()))).expect("json is utf-8")
}

/// verify-error.js `originHint`: the log line for a refusal. The Origin header is the caller's to
/// choose, so it is printed escaped and cut short, never as a second line.
pub fn origin_hint(key: &str, origin: Option<String>, expected: &str, site: &str) -> String {
    let cut = |s: &str, n: usize| s.chars().take(n).collect::<String>();
    let shown = origin.as_deref().map_or("(none)".to_owned(), |o| js_string(&cut(o, 200)));
    let head = format!("refused cross-origin {key}: origin={shown} expected={expected}");
    if !site.is_empty() {
        return format!("{head} (the browser says sec-fetch-site={}: open the app at its own address, where the web service proxies /api, not from another site)", js_string(&cut(site, 20)));
    }
    let o = origin.unwrap_or_default();
    let Ok(u) = url::Url::parse(&o) else { return head };
    let ou = u.origin().ascii_serialization();
    if !matches!(u.scheme(), "http" | "https") || ou != o.trim_end_matches('/') {
        return head;
    }
    format!("{head}. If {ou} is where you open ModernGym, set ORIGIN={ou} and RP_ID={} on the api service and restart it (docs/SELF_HOSTING.md)", u.host_str().unwrap_or(""))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origins_match_ignores_trailing_slashes_only() {
        assert!(origins_match("http://a/", "http://a"));
        assert!(origins_match("http://a///", "http://a/"));
        assert!(!origins_match("http://a:80", "http://a"));
        assert!(!origins_match("http://A", "http://a"));
    }

    #[test]
    fn the_hint_names_the_fix_or_the_site() {
        let s = origin_hint("POST /api/data", Some("http://192.168.1.5:8080/".into()), "http://localhost:8080", "");
        assert!(s.ends_with("set ORIGIN=http://192.168.1.5:8080 and RP_ID=192.168.1.5 on the api service and restart it (docs/SELF_HOSTING.md)"), "{s}");
        assert_eq!(origin_hint("K", None, "E", ""), "refused cross-origin K: origin=(none) expected=E");
        assert!(origin_hint("K", Some("x\"y".into()), "E", "cross-site").contains(r#"origin="x\"y" expected=E (the browser says sec-fetch-site="cross-site""#));
        assert_eq!(origin_hint("K", Some("ftp://h".into()), "E", ""), "refused cross-origin K: origin=\"ftp://h\" expected=E");
    }
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod parity {
    use std::sync::Arc;

    use axum::body::Body;
    use serde_json::json;

    use super::*;
    use crate::session_mint::Mint;

    fn shared() -> Arc<Shared> {
        let sh = Shared::new(crate::env::Config::for_data(&std::env::temp_dir()));
        sh.with_core(|c| c.db = json!({"users": [{"id": "u1", "sv": 0}]}));
        sh
    }

    fn token(sh: &Shared) -> String {
        Mint { secret: sh.files.secret.clone(), secure: false, days: 90.0, same_site: "Lax" }.make_session(&json!({"id": "u1"}), "b", None, crate::rate_limit::now_ms())
    }

    fn req(method: &str, headers: &[(String, String)]) -> Request {
        let mut b = Request::builder().method(method).uri("/api/x");
        for (k, v) in headers {
            // bytes as Node reads them: latin1
            b = b.header(k.as_str(), axum::http::HeaderValue::from_bytes(&v.chars().map(|c| c as u8).collect::<Vec<u8>>()).unwrap());
        }
        b.body(Body::empty()).unwrap()
    }

    fn strs(v: &Value, k: &str) -> Vec<String> {
        v[k].as_array().unwrap().iter().map(|s| s.as_str().unwrap().to_owned()).collect()
    }

    /// The three sets are Node's, in Node's order (rust/tools/gen-csrf.mjs reads them out of server.js).
    #[test]
    fn the_route_sets_are_servers_js_sets() {
        let sets = jsjson::parse(include_str!("../../tools/csrf-sets.json").as_bytes(), 64).unwrap();
        assert_eq!(strs(&sets, "CSRF_EXEMPT"), CSRF_EXEMPT);
        assert_eq!(strs(&sets, "PASSKEY_ROUTES"), PASSKEY_ROUTES);
        assert_eq!(strs(&sets, "SIGN_IN_ROUTES"), SIGN_IN_ROUTES);
    }

    /// `csrfOk` of server.js, run as it is on a grid of methods, routes and headers: the same answers.
    #[test]
    fn csrf_ok_matches_node_on_the_grid() {
        let sh = shared();
        let tok = token(&sh);
        let rows = jsjson::parse(include_str!("../../tools/csrf.json").as_bytes(), 64).unwrap();
        let rows = rows.as_array().unwrap();
        assert!(rows.len() > 2000);
        for r in rows {
            let hs: Vec<(String, String)> = r["headers"].as_object().unwrap().iter().map(|(k, v)| (k.clone(), v.as_str().unwrap().replace("Bearer valid", &format!("Bearer {tok}")).replace("bearer valid", &format!("bearer {tok}")))).collect();
            let want = r["want"].as_bool().unwrap();
            let (method, key) = (r["method"].as_str().unwrap(), r["key"].as_str().unwrap());
            assert_eq!(csrf_ok(&sh, &req(method, &hs), key), want, "{method} {key} {:?}", r["headers"]);
        }
    }

    #[test]
    fn refusals_are_a_401_for_a_dead_bearer_and_a_403_with_the_expected_origin_otherwise() {
        let sh = shared();
        let h = |v: &[(&str, &str)]| v.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect::<Vec<_>>();
        let dead = check(&sh, &req("POST", &h(&[("authorization", "Bearer junk"), ("sec-fetch-site", "cross-site")])), "POST /api/logout").unwrap();
        assert_eq!(dead.status(), 401);
        let cross = check(&sh, &req("POST", &h(&[("sec-fetch-site", "cross-site")])), "POST /api/logout").unwrap();
        assert_eq!(cross.status(), 403);
        let (_, body) = cross.into_parts();
        let bytes = futures_util::FutureExt::now_or_never(http_body_util::BodyExt::collect(body)).unwrap().unwrap().to_bytes();
        assert_eq!(&bytes[..], br#"{"error":"cross-origin request refused","code":"origin-mismatch","expected":"http://localhost:8080"}"#);
        // a cookie beside a dead bearer: nothing is said about the bearer, it is the cookie's request
        let both = check(&sh, &req("POST", &h(&[("authorization", "Bearer junk"), ("cookie", "gymsid=x"), ("sec-fetch-site", "cross-site")])), "POST /api/logout").unwrap();
        assert_eq!(both.status(), 403);
        assert!(check(&sh, &req("POST", &h(&[("sec-fetch-site", "same-origin")])), "POST /api/logout").is_none());
    }

    #[test]
    fn the_burst_budget_is_spent_after_the_origin_check_and_only_on_counted_routes() {
        let sh = shared();
        let peer: std::net::SocketAddr = "10.0.0.9:1".parse().unwrap();
        let r = req("POST", &[]);
        assert!(crate::rate_limit::throttle(&sh, &r, "POST /api/logout", peer).is_none(), "not a counted route");
        for _ in 0..60 {
            assert!(crate::rate_limit::throttle(&sh, &r, "POST /api/login/password", peer).is_none());
        }
        let refused = crate::rate_limit::throttle(&sh, &r, "POST /api/login/password", peer).expect("the 61st is refused");
        assert_eq!(refused.status(), 429);
        assert!(refused.headers()["retry-after"].to_str().unwrap().parse::<u32>().unwrap() >= 1);
        // another address has its own budget
        assert!(crate::rate_limit::throttle(&sh, &r, "POST /api/login/password", "10.0.0.10:1".parse().unwrap()).is_none());
        // a pause on the kind refuses even a request within budget: password kind, address 10.0.0.10
        sh.with_core(|c| {
            let now = crate::rate_limit::now_ms();
            for _ in 0..21 {
                c.limits.addr_fails.fail("password|10.0.0.10", now, &|_| false);
            }
        });
        let paused = crate::rate_limit::throttle(&sh, &r, "POST /api/login/password", "10.0.0.10:1".parse().unwrap()).expect("paused");
        assert_eq!(paused.status(), 429);
        assert!(crate::rate_limit::throttle(&sh, &r, "POST /api/pair/create", "10.0.0.10:1".parse().unwrap()).is_none(), "a null kind asks no pause");
    }
}
