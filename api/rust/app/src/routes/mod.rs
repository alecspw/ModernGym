//! Routes Rust answers itself, from read-only views of DATA_DIR; everything else (and anything a
//! route here is not sure about) goes to the Node child.
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::body::Body;
use axum::extract::{ConnectInfo, Request, State};
use axum::http::header::{CONTENT_LENGTH, ORIGIN, TRANSFER_ENCODING};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::Response;

use crate::db_mirror::Mirror;
use crate::proxy::{Front, proxy};
use crate::session::js_trim;
use crate::state_read::States;

mod data_rev;
mod push_key;

pub struct Local {
    data: PathBuf,
    pub secure: bool,
    /// ./data/secret as server.js read it at boot; None = never answer a session route here.
    pub secret: Option<String>,
    pub mirror: Mirror,
    pub states: States,
    pub push_key: Mutex<Option<Arc<[u8]>>>,
}

impl Local {
    pub fn new(data: &Path, secure: bool) -> Local {
        // server.js: fs.readFileSync(secretFile, 'utf8').trim()
        let secret = match std::fs::read(data.join("secret")) {
            Ok(b) => Some(js_trim(&String::from_utf8_lossy(&b)).to_owned()),
            Err(e) => {
                eprintln!("mg-api: cannot read {}/secret ({e}); sessions are left to the api", data.display());
                None
            }
        };
        Local { data: data.to_path_buf(), secure, secret, mirror: Mirror::new(data), states: States::new(data), push_key: Mutex::new(None) }
    }
    pub fn data(&self) -> &Path {
        &self.data
    }
}

pub fn router() -> Router<Front> {
    Router::new().fallback(dispatch)
}

/// An origin-form GET with no body, which is all these routes take; the path must be the exact
/// one (anything Node's URL handling would normalise or refuse goes to Node).
fn plain_get(req: &Request) -> bool {
    req.method() == Method::GET
        && req.uri().scheme().is_none()
        && !req.headers().contains_key(CONTENT_LENGTH)
        && !req.headers().contains_key(TRANSFER_ENCODING)
}

async fn dispatch(state: State<Front>, peer: ConnectInfo<SocketAddr>, req: Request) -> Response {
    if plain_get(&req) {
        let r = match req.uri().path() {
            "/api/data/rev" => data_rev::answer(&state.0.local, req.headers()),
            "/api/push/public-key" => push_key::answer(&state.0.local, req.headers()),
            _ => None,
        };
        if let Some(r) = r {
            return r;
        }
    }
    proxy(state, peer, req).await
}

/// server.js `json()` plus the CORS echo every request gets: the headers that matter.
/// `None` when the Origin header is not plain ASCII (Node would treat it as a string; ask it).
pub fn json_response(status: StatusCode, body: impl Into<Body>, headers: &HeaderMap) -> Option<Response> {
    let mut r = Response::new(body.into());
    *r.status_mut() = status;
    let h = r.headers_mut();
    if let Some(o) = headers.get(ORIGIN) {
        o.to_str().ok()?;
        if !o.is_empty() {
            h.insert("access-control-allow-origin", o.clone());
            h.insert("vary", HeaderValue::from_static("Origin"));
        }
    }
    h.insert("content-type", HeaderValue::from_static("application/json"));
    h.insert("cache-control", HeaderValue::from_static("no-store"));
    Some(r)
}

