//! Who is an admin and who is the owner (server.js `isAdmin`, `ownerId`, `isOwner`,
//! `claimFirstAdmin`). A2 wrote this part because the sign-in answers carry it; AD1 adds the rest
//! (the admin routes and the guards in front of them) to this file.
use serde_json::Value;

use crate::env::Config;

/// `!!user && (user.admin === true || ADMIN_UIDS.includes(user.id))`
pub fn is_admin(cfg: &Config, user: &Value) -> bool {
    user.get("admin") == Some(&Value::Bool(true)) || user.get("id").and_then(Value::as_str).is_some_and(|id| cfg.admin_uids.iter().any(|a| a == id))
}

/// One owner per instance: the admin flagged `owner: true`, else the first ADMIN_UIDS entry that
/// has a profile, else the oldest admin record. Decided on every call, never cached.
pub fn owner_id<'a>(cfg: &Config, db: &'a Value) -> Option<&'a Value> {
    let users = crate::db::users(db);
    if let Some(u) = users.iter().find(|u| u.get("owner") == Some(&Value::Bool(true)) && is_admin(cfg, u)) {
        return u.get("id");
    }
    let known = |id: &str| users.iter().any(|u| u.get("id").and_then(Value::as_str) == Some(id));
    if let Some(id) = cfg.admin_uids.iter().find(|id| known(id)) {
        return users.iter().find_map(|u| u.get("id").filter(|v| v.as_str() == Some(id)));
    }
    users.iter().find(|u| is_admin(cfg, u)).and_then(|u| u.get("id"))
}

/// `!!user && isAdmin(user) && user.id === ownerId()`
pub fn is_owner(cfg: &Config, db: &Value, user: &Value) -> bool {
    is_admin(cfg, user) && owner_id(cfg, db).is_some_and(|o| user.get("id") == Some(o))
}

/// The first profile made on an instance with no profiles at all becomes its admin and owner
/// (FIRST_USER_ADMIN). Called with the `core` lock held, right before the push, so two racing
/// registrations cannot both see an empty instance. True when it did: the caller records the
/// `admin.first-user` audit line, after the save.
pub fn claim_first_admin(cfg: &Config, db: &Value, user: &mut Value) -> bool {
    if !cfg.first_user_admin || !crate::db::users(db).is_empty() {
        return false;
    }
    user["admin"] = Value::Bool(true);
    user["owner"] = Value::Bool(true);
    true
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod tests {
    use super::*;
    use serde_json::json;

    fn cfg(uids: &[&str]) -> Config {
        let mut c = Config::for_data(std::path::Path::new("."));
        c.admin_uids = uids.iter().map(|s| s.to_string()).collect();
        c
    }

    #[test]
    fn admin_is_the_flag_or_the_env_list() {
        let c = cfg(&["e"]);
        assert!(is_admin(&c, &json!({"id": "a", "admin": true})));
        assert!(!is_admin(&c, &json!({"id": "a", "admin": "true"})));
        assert!(is_admin(&c, &json!({"id": "e"})));
        assert!(!is_admin(&c, &json!({"id": 5})));
    }

    #[test]
    fn the_owner_follows_node_s_three_rules() {
        let db = json!({"users": [{"id": "a", "admin": true}, {"id": "b", "admin": true, "owner": true}, {"id": "e"}]});
        assert_eq!(owner_id(&cfg(&["e"]), &db), Some(&json!("b")), "the flagged owner wins");
        let db = json!({"users": [{"id": "a", "admin": true}, {"id": "e"}]});
        assert_eq!(owner_id(&cfg(&["x", "e"]), &db), Some(&json!("e")), "then the first ADMIN_UIDS entry that has a profile");
        assert_eq!(owner_id(&cfg(&[]), &db), Some(&json!("a")), "then the oldest admin");
        assert_eq!(owner_id(&cfg(&[]), &json!({"users": [{"id": "a"}]})), None);
        // a flagged owner who is no longer an admin does not count
        let db = json!({"users": [{"id": "a", "owner": true}, {"id": "b", "admin": true}]});
        assert_eq!(owner_id(&cfg(&[]), &db), Some(&json!("b")));
        assert!(is_owner(&cfg(&[]), &db, &db["users"][1]) && !is_owner(&cfg(&[]), &db, &db["users"][0]));
    }

    #[test]
    fn only_the_first_profile_of_an_empty_instance_is_claimed() {
        let mut c = cfg(&[]);
        let mut u = json!({"id": "a"});
        assert!(!claim_first_admin(&c, &json!({"users": []}), &mut u));
        c.first_user_admin = true;
        assert!(!claim_first_admin(&c, &json!({"users": [{"id": "z"}]}), &mut u) && u.get("admin").is_none());
        assert!(claim_first_admin(&c, &json!({"users": []}), &mut u));
        assert_eq!(u, json!({"id": "a", "admin": true, "owner": true}));
    }
}
