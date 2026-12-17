//! Routes Rust answers itself; everything else goes to the Node child.
use axum::Router;

use crate::proxy::{Front, proxy};

pub fn router() -> Router<Front> {
    Router::new().fallback(proxy)
}
