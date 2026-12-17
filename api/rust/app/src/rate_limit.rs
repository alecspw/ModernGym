//! Stub (C1): A1 (limiter windows) fills this module.

/// The in-memory state this module keeps in `Core`; its work package fills it.
#[derive(Default)]
pub struct Mem {}

/// The route throttles (`THROTTLED`, `AUTH_BURST`): `Some(answer)` refuses the request. Allows everything until A1.
pub fn throttle(_req: &axum::extract::Request, _key: &str, _peer: std::net::SocketAddr) -> Option<axum::response::Response> {
    None
}
