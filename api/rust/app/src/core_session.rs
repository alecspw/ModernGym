//! The user a session token stands for, looked up in `Core.db` instead of in the file mirror
//! (P1's `session.rs` verifies the token; this is server.js `sessionUser` from `db.users.find` on).
use serde_json::Value;

use crate::db;
use crate::db_mirror::truthy;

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
}
