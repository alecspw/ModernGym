//! Stub (C1): A1 fills this module (CORS preflights, `Access-Control-Allow-Private-Network`).
use axum::extract::Request;
use axum::response::Response;

/// The answer to an OPTIONS request. 501 until A1.
pub fn preflight(_req: &Request) -> Response {
    crate::routes::unported()
}
