//! Stub (C1): A1 fills this module (`origin.js`, CSRF_EXEMPT, PASSKEY_ROUTES, SIGN_IN_ROUTES).
use axum::extract::Request;
use axum::response::Response;

/// server.js `csrfOk`: `Some(answer)` refuses the request. Allows everything until A1.
pub fn check(_req: &Request, _key: &str) -> Option<Response> {
    None
}
