//! `GET /api/data/rev`: `{rev, wid?}` of the signed-in profile's state document.
//! Only a valid session is answered here: every refusal goes to Node, so its anon-flood
//! throttling and audit see it.
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;

use super::{Local, json_response};
use crate::session::{self, Claim};

/// `None` = not a valid session, or not sure: proxy it to Node.
pub fn answer(l: &Local, headers: &HeaderMap) -> Option<Response> {
    let secret = l.secret.as_deref()?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as f64;
    let Claim::Token { uid, ver } = session::claim(headers, secret, l.secure, now) else { return None };
    let users = l.mirror.users().inspect_err(|e| eprintln!("mg-api: {e}; proxying")).ok()?;
    // sessionUser: no such user, disabled, or a bumped `sv` all read as signed out
    let user = users.find(&uid).filter(|u| !u.disabled && u.sv == ver)?;
    let body = l.states.rev(&user.id).inspect_err(|e| eprintln!("mg-api: {e}; proxying")).ok()?;
    json_response(StatusCode::OK, axum::body::Bytes::copy_from_slice(&body), headers)
}
