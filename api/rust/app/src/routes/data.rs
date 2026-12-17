//! The sync routes in core mode (HANDOFF-rust-plan.md 12.4 S1): `GET /api/data` (with `notePull`),
//! `PUT /api/data` (every check of server.js :3257-3309, then `commitState`) and `GET /api/data/rev`.
//! The read, the 409 decision and the durable write of a PUT happen under the profile's lock in one
//! `with_state` (R1), and the answer is built only after the write (R3).
use std::sync::Arc;

use axum::body::Body;
use axum::response::Response;
use serde_json::{Map, Value};

use super::{Ctx, Route};
use crate::body::{self, BodyError, HttpError, ReadOpts};
use crate::commit;
use crate::core::Shared;
use crate::core_session::{self, Session};
use crate::db_mirror::truthy;
use crate::state::{Step, with_state};

/// server.js PULL_NOTE_MS: `lastPull` is written at most every ten minutes per profile.
const PULL_NOTE_MS: f64 = 10.0 * 60.0 * 1000.0;

fn obj<const N: usize>(pairs: [(&str, Value); N]) -> Value {
    Value::Object(Map::from_iter(pairs.into_iter().map(|(k, v)| (k.to_owned(), v))))
}

fn uid_of(s: &Session) -> String {
    s.user.get("id").and_then(Value::as_str).unwrap_or("").to_owned()
}

/// The `sv` the session carried (it equals the row's, `session_user` checked), for `with_state`'s
/// re-check under the lock. A negative one (only a hand-made token) skips that part of the re-check.
fn sv_of(s: &Session) -> Option<u64> {
    let sv = core_session::sv_of(&s.user);
    (sv >= 0.0).then_some(sv as u64)
}

fn state_required() -> Response {
    body::error_response(400, "state required")
}

fn invalid_state() -> Response {
    body::error_response(400, "invalid state")
}

/// server.js `notePull(user)`: `lastPull` moves when it is unset or ten minutes old, then saveDb,
/// whose failure is only logged.
async fn note_pull(sh: &Arc<Shared>, uid: &str) {
    let now = crate::rate_limit::now_ms();
    let moved = sh.with_core(|c| {
        let Some(u) = c.db.get_mut("users").and_then(Value::as_array_mut).and_then(|us| us.iter_mut().find(|u| u.get("id").and_then(Value::as_str) == Some(uid))) else {
            return false;
        };
        let last = u.get("lastPull").filter(|v| truthy(v));
        // `now - user.lastPull`: JS subtraction reads a numeric string as its number
        let last_ms = last.map(|v| match v {
            Value::String(s) => crate::session_mint::js_number(s),
            v => v.as_f64().unwrap_or(f64::NAN),
        });
        if last_ms.is_some_and(|l| now - l < PULL_NOTE_MS) {
            return false;
        }
        if let Some(o) = u.as_object_mut() {
            o.insert("lastPull".into(), Value::from(now as u64));
        }
        true
    });
    if moved && let Err(e) = sh.mutate(|_| ()).await.1 {
        eprintln!("db save failed {e}");
    }
}

async fn get_data(c: Ctx) -> Result<Response, HttpError> {
    let Some(s) = core_session::session_of(&c.sh, c.req.headers()) else { return Ok(body::error_response(401, "not signed in")) };
    let uid = uid_of(&s);
    // read under the profile's lock, so the answer holds every write already acknowledged
    let state = with_state(&c.sh, &uid, sv_of(&s), |cur| Ok(Step::Keep(cur))).await?;
    note_pull(&c.sh, &uid).await;
    let rev = commit::cur_rev(state.as_ref());
    Ok(body::json(200, &obj([("state", commit::for_client(state.as_ref())), ("rev", rev)])))
}

async fn get_rev(c: Ctx) -> Result<Response, HttpError> {
    let Some(s) = core_session::session_of(&c.sh, c.req.headers()) else { return Ok(body::error_response(401, "not signed in")) };
    let uid = uid_of(&s);
    // readStateCached: a file that cannot be read is no document, rev 0
    let bytes = crate::state_read::states(&c.sh.cfg.data).rev(&uid).map(|b| b.to_vec()).unwrap_or_else(|_| crate::state_read::rev_body(&Value::Null));
    let mut r = body::json(200, &Value::Null);
    *r.body_mut() = Body::from(bytes);
    Ok(r)
}

async fn put_data(mut c: Ctx) -> Result<Response, HttpError> {
    let Some(s) = core_session::session_of(&c.sh, c.req.headers()) else { return Ok(body::error_response(401, "not signed in")) };
    let uid = uid_of(&s);
    let mut b = match body::read_json(&mut c.req, ReadOpts { gzip: true }).await {
        Ok(v) => v,
        // plan 9a: a body deeper than 4096 is the bad state Node's stringify would refuse
        Err(BodyError::TooDeep) => return Ok(invalid_state()),
        Err(BodyError::Http(e)) => return Err(e),
    };
    // The upload awaited: the account may have been deleted (or signed out everywhere) meanwhile.
    // with_state checks again under the lock; this one keeps Node's order of answers.
    if core_session::session_of(&c.sh, c.req.headers()).is_none_or(|n| uid_of(&n) != uid) {
        return Ok(body::error_response(401, "not signed in"));
    }
    let body = b.as_object_mut().expect("read_json gives an object");
    let mut state = match body.shift_remove("state") {
        Some(st @ (Value::Object(_) | Value::Array(_))) => st,
        _ => return Ok(state_required()),
    };
    // an object with nothing of the profile in it (`{}`, `{"_rev":5}`) would empty the document
    if let Value::Object(m) = &state
        && !m.keys().any(|k| k != "_rev" && k != "_ts")
    {
        return Ok(state_required());
    }
    let list = |v: Option<&Value>| matches!(v, None | Some(Value::Null | Value::Array(_)));
    let Value::Object(st) = &mut state else { return Ok(invalid_state()) };
    if !list(st.get("workouts")) || !list(st.get("routines")) {
        return Ok(invalid_state());
    }
    // entries that are not objects are dropped, not refused (server.js `records`)
    for k in ["workouts", "routines"] {
        if let Some(Value::Array(a)) = st.get_mut(k) {
            a.retain(Value::is_object);
        }
    }
    let Value::Object(st) = state else { unreachable!() };
    let base_rev = body.get("baseRev").cloned();
    let base_wid = body.get("baseWid").cloned();
    let stamped = body.get("stamped") == Some(&Value::Bool(true));
    let key = c.key;
    let (status, out) = with_state(&c.sh, &uid, sv_of(&s), move |cur| {
        if let Some(refused) = commit::conflict(cur.as_ref(), base_rev.as_ref(), base_wid.as_ref()) {
            return Ok(Step::Keep((409, refused)));
        }
        let over = commit::over_read(cur.as_ref(), base_rev.as_ref());
        commit::commit_state(cur, st, over, stamped, key)
    })
    .await?;
    Ok(body::json(status, &out))
}

pub fn routes() -> &'static [Route] {
    &[
        Route { key: "GET /api/data", handler: |c| Box::pin(get_data(c)) },
        Route { key: "PUT /api/data", handler: |c| Box::pin(put_data(c)) },
        Route { key: "GET /api/data/rev", handler: |c| Box::pin(get_rev(c)) },
    ]
}
