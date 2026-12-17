//! The user a session token stands for, looked up in `Core.db` instead of in the file mirror
//! (P1's `session.rs` verifies the token; this is server.js `sessionUser` from `db.users.find` on).
use axum::http::HeaderMap;
use axum::http::header::AUTHORIZATION;
use serde_json::Value;

use crate::core::Shared;
use crate::db;
use crate::db_mirror::truthy;
use crate::session::{self, Claim, js_trim};

/// `user.sv || 0`; NaN when it is something a number never equals (a string, `true`): the same
/// reading `db_mirror` gives the file.
pub fn sv_of(user: &Value) -> f64 {
    match user.get("sv") {
        None | Some(Value::Null | Value::Bool(false)) => 0.0,
        Some(Value::Number(n)) => n.as_f64().filter(|f| *f != 0.0).unwrap_or(0.0),
        Some(Value::String(s)) if s.is_empty() => 0.0,
        Some(_) => f64::NAN,
    }
}

/// The user row for a verified token (`Claim::Token { uid, ver }`): it exists, is not disabled
/// ("disabled accounts are locked out everywhere") and the token carries the current `sv`.
pub fn session_user<'a>(db: &'a Value, uid: &str, ver: f64) -> Option<&'a Value> {
    let user = db::find_user(db, uid)?;
    (!user.get("disabled").is_some_and(truthy) && ver == sv_of(user)).then_some(user)
}

/// server.js `sessionOf`: the user a request is signed in as (a copy of the row as it is now), and
/// whether the token came in an Authorization header (a paired phone) rather than the cookie.
/// Shared by every route that reads a session (A2, A3, S2).
pub struct Session {
    pub user: Value,
    pub bearer: bool,
}

pub fn session_of(sh: &Shared, h: &HeaderMap) -> Option<Session> {
    sh.with_core(|c| session_in(sh, h, &c.db, crate::rate_limit::now_ms()))
}

/// `session_of` over a db the caller already holds (under the `core` lock), for the routes that ask
/// "is this session still live?" again right before they change something, with no gap in between.
pub fn session_in(sh: &Shared, h: &HeaderMap, db: &Value, now: f64) -> Option<Session> {
    let user = match session::claim(h, &sh.files.secret, sh.cfg.secure, now) {
        Claim::Anonymous => return None,
        Claim::Token { uid, ver } => session_user(db, &uid, ver)?.clone(),
        Claim::Unsure => lenient(sh, h, db, now)?,
    };
    // `bearer: !cookie`: no cookie token (a missing, empty or disagreeing one) means the header was read
    let cookie = matches!(session::cookie_token(h, sh.cfg.secure), Ok(Some(c)) if !c.is_empty());
    Some(Session { user, bearer: !cookie })
}

/// `sessionUser` for a token whose payload `claim` does not model (an expiry or version spelled
/// other than in digits): JS `+exp < Date.now()` and `Number(ver)`, which can be NaN, a float or hex.
fn lenient(sh: &Shared, h: &HeaderMap, db: &Value, now: f64) -> Option<Value> {
    let tok = match session::cookie_token(h, sh.cfg.secure) {
        Ok(Some(c)) if !c.is_empty() => c,
        Ok(_) => js_trim(h.get(AUTHORIZATION)?.to_str().ok()?.strip_prefix("Bearer ")?).to_owned(),
        Err(()) => return None,
    };
    let payload = session::verify_sig(&sh.files.secret, &tok)?;
    let mut it = payload.split(':');
    let (uid, exp, ver) = (it.next().unwrap_or(""), it.next(), it.next());
    // `+exp` of a missing field is NaN, which is never less than now
    if uid.is_empty() || exp.map_or(f64::NAN, crate::session_mint::js_number) < now {
        return None;
    }
    let claimed = ver.map_or(0.0, crate::session_mint::js_number);
    if !claimed.is_finite() || claimed.fract() != 0.0 {
        return None;
    }
    session_user(db, uid, claimed).cloned()
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_token_needs_a_live_user_at_the_current_version() {
        let db = json!({"users": [{"id": "a", "sv": 2}, {"id": "b", "disabled": true}, {"id": "a", "sv": 9}, {"id": "c", "sv": "x"}, {"id": "d"}]});
        assert!(session_user(&db, "a", 2.0).is_some(), "first match wins");
        assert!(session_user(&db, "a", 9.0).is_none());
        assert!(session_user(&db, "b", 0.0).is_none(), "disabled");
        assert!(session_user(&db, "c", f64::NAN).is_none());
        assert!(session_user(&db, "d", 0.0).is_some());
        assert!(session_user(&db, "zz", 0.0).is_none());
        assert!(session_user(&json!({}), "a", 0.0).is_none());
    }

    fn shared(sv: serde_json::Value) -> (std::sync::Arc<Shared>, Value) {
        let d = crate::durable::test_util::scratch("sessin");
        let mut sh = Shared::new(crate::env::Config::for_data(&d));
        std::sync::Arc::get_mut(&mut sh).expect("one owner").files.secret = "s3cret".into();
        std::fs::remove_dir_all(d).unwrap();
        (sh, json!({"users": [{"id": "u1", "sv": sv}]}))
    }
    fn headers(token: &str, as_bearer: bool) -> HeaderMap {
        let mut h = HeaderMap::new();
        let (name, v) = if as_bearer { ("authorization", format!("Bearer {token}")) } else { ("cookie", format!("gymsid={token}")) };
        h.insert(name, v.parse().unwrap());
        h
    }
    fn token(secret: &str, payload: &str) -> String {
        crate::session::sign_for_tests(secret, payload)
    }

    /// Tokens claim() does not model are read the way JS reads them: `+exp < Date.now()`, `Number(ver)`.
    #[test]
    fn odd_spellings_of_exp_and_version_are_read_like_js() {
        let (sh, db) = shared(json!(2));
        let now = 1_000.0;
        let ok = |payload: &str, bearer| session_in(&sh, &headers(&token("s3cret", payload), bearer), &db, now).map(|s| s.bearer);
        assert_eq!(ok("u1:5000:2:c", false), Some(false), "digits: the fast path");
        assert_eq!(ok("u1:Infinity:2:c", false), Some(false), "SESSION_DAYS=Infinity");
        assert_eq!(ok("u1:Infinity:2:b", true), Some(true), "a bearer");
        assert_eq!(ok("u1:5e3:2.0", false), Some(false), "exponent and 2.0 are numbers");
        assert_eq!(ok("u1:0x1388:0x2", false), Some(false), "hex");
        assert_eq!(ok("u1:abc:2", false), Some(false), "an expiry that is NaN is never in the past");
        assert_eq!(ok("u1::2", false), None, "an empty one is 0");
        assert_eq!(ok("u1:5e2:2", false), None, "expired");
        assert_eq!(ok("u1:5e3:2.5", false), None, "a version that is not an integer");
        assert_eq!(ok("u1:5e3:3", false), None, "another version");
        assert_eq!(ok("u1:5e3:NaN", false), None);
        assert_eq!(ok("u1:5e3:Infinity", false), None);
        assert_eq!(session_in(&sh, &headers(&token("other", "u1:5e3:2"), false), &db, now).map(|s| s.bearer), None, "a bad signature");
    }
}
