//! `GET /api/data/rev`: `{rev, wid?}` of the signed-in profile's state document.
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;

use super::{Local, json_response};
use crate::session::{self, Claim};

const NOT_SIGNED_IN: &str = r#"{"error":"not signed in"}"#;

/// `None` = not sure: proxy it to Node.
pub fn answer(l: &Local, headers: &HeaderMap) -> Option<Response> {
    let secret = l.secret.as_deref()?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as f64;
    let (uid, ver) = match session::claim(headers, secret, l.secure, now) {
        Claim::Anonymous => return json_response(StatusCode::UNAUTHORIZED, NOT_SIGNED_IN, headers),
        Claim::Unsure => return None,
        Claim::Token { uid, ver } => (uid, ver),
    };
    let users = l.mirror.users().inspect_err(|e| eprintln!("mg-api: {e}; proxying")).ok()?;
    // sessionUser: no such user, disabled, or a bumped `sv` all read as signed out
    let user = users.find(&uid).filter(|u| !u.disabled && u.sv == ver);
    let Some(user) = user else { return json_response(StatusCode::UNAUTHORIZED, NOT_SIGNED_IN, headers) };
    let body = l.states.rev(&user.id).inspect_err(|e| eprintln!("mg-api: {e}; proxying")).ok()?;
    json_response(StatusCode::OK, axum::body::Bytes::copy_from_slice(&body), headers)
}
