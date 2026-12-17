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
mod oauth_meta;
mod push_key;

pub struct Local {
    data: PathBuf,
    pub secure: bool,
    /// ./data/secret as server.js read it at boot; None = never answer a session route here.
    pub secret: Option<String>,
    pub mirror: Mirror,
    pub states: States,
    pub push_key: Mutex<Option<Arc<[u8]>>>,
    /// The OAuth discovery documents; None while MCP is off.
    oauth: Option<oauth_meta::OauthMeta>,
}

impl Local {
    pub fn new(data: &Path, secure: bool, origin: &str) -> Local {
        // server.js: fs.readFileSync(secretFile, 'utf8').trim()
        let secret = match std::fs::read(data.join("secret")) {
            Ok(b) => Some(js_trim(&String::from_utf8_lossy(&b)).to_owned()),
            Err(e) => {
                eprintln!("mg-api: cannot read {}/secret ({e}); sessions are left to the api", data.display());
                None
            }
        };
        Local { data: data.to_path_buf(), secure, secret, mirror: Mirror::new(data), states: States::new(data), push_key: Mutex::new(None), oauth: oauth_meta::OauthMeta::from_env(origin) }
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
            p if p.starts_with("/.well-known/") => state.0.local.oauth.as_ref().and_then(|m| m.answer(p, req.headers())),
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


// ---------------------------------------------------------------------------------------------
// Core mode (`--core`): the table of routes Rust answers by itself, and the dispatch that goes
// with it (HANDOFF-rust-plan.md 12.7.7). server.js is never started and nothing here proxies.
// ---------------------------------------------------------------------------------------------

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::pin::Pin;
use std::sync::OnceLock;

use axum::http::header::VARY;

use crate::body::{self, BodyDeadline, HttpError};
use crate::core::Shared;

// One module per route group; each is a stub until its work package fills `routes()`.
mod account_delete;
mod admin;
mod calendar;
mod data;
mod device_link;
mod health;
mod media;
mod oauth;
mod passkeys;
mod password;
mod push;
mod session;
mod ticks;
mod tokens;
mod watch;
mod well_known;

pub type Handler = fn(Ctx) -> Pin<Box<dyn Future<Output = Result<Response, HttpError>> + Send>>;

#[allow(dead_code)] // the handlers that read these arrive with the work packages
pub struct Ctx {
    pub sh: Arc<Shared>,
    pub req: Request,
    pub peer: SocketAddr,
    pub key: &'static str,
    /// The path parameter of `GET /api/media/{hash}` and `GET /api/calendar/{token}.ics`.
    pub param: Option<String>,
}

pub struct Route {
    pub key: &'static str,
    pub handler: Handler,
}

/// The core table: the concatenation of every module's `routes()`. Keys exactly as server.js and
/// openapi.yaml write them ("PUT /api/data", "GET /api/media/{hash}").
fn table() -> &'static HashMap<&'static str, Handler> {
    static T: OnceLock<HashMap<&'static str, Handler>> = OnceLock::new();
    T.get_or_init(|| {
        let mut t = HashMap::new();
        for rs in [
            health::routes(),
            data::routes(),
            session::routes(),
            password::routes(),
            passkeys::routes(),
            push::routes(),
            ticks::routes(),
            tokens::routes(),
            calendar::routes(),
            oauth::routes(),
            well_known::routes(),
            device_link::routes(),
            watch::routes(),
            media::routes(),
            admin::routes(),
            account_delete::routes(),
        ] {
            for r in rs {
                assert!(t.insert(r.key, r.handler).is_none(), "route {} is in two modules", r.key);
            }
        }
        t
    })
}

/// openapi.yaml, embedded: "routes Node has" are its path+method pairs (`openapi-routes.test.js`
/// keeps that file complete). The image's build stage COPYs api/openapi.yaml.
const OPENAPI: &str = include_str!("../../../../openapi.yaml");

fn node_routes() -> &'static HashSet<String> {
    static S: OnceLock<HashSet<String>> = OnceLock::new();
    S.get_or_init(|| openapi_keys(OPENAPI))
}

/// `paths:` entries are indented two spaces (`  /api/data:`), their methods four (`    get:`).
fn openapi_keys(yaml: &str) -> HashSet<String> {
    let mut keys = HashSet::new();
    let (mut in_paths, mut path) = (false, "");
    for line in yaml.lines().map(str::trim_end) {
        if !line.starts_with(' ') && !line.is_empty() && !line.starts_with('#') {
            in_paths = line == "paths:";
            continue;
        }
        if !in_paths {
            continue;
        }
        if line.starts_with("  /") && line.ends_with(':') {
            path = &line[2..line.len() - 1];
        } else if let Some(m) = line.strip_prefix("    ").and_then(|r| r.strip_suffix(':'))
            && ["get", "put", "post", "delete", "patch", "head", "options"].contains(&m)
            && !path.is_empty()
        {
            keys.insert(format!("{} {path}", m.to_ascii_uppercase()));
        }
    }
    keys
}

/// A service error makes hyper drop the connection: Node's `socket.destroy()`.
#[derive(Debug)]
pub struct Cut;
impl std::fmt::Display for Cut {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("connection cut")
    }
}
impl std::error::Error for Cut {}

pub fn unported() -> Response {
    let mut o = serde_json::Map::new();
    o.insert("error".into(), "not in the core image yet".into());
    o.insert("code".into(), "core-unported".into());
    body::json(501, &serde_json::Value::Object(o))
}

/// `/^\/api\/media\/([0-9a-f]{64})$/`
fn media_hash(p: &str) -> Option<&str> {
    let h = p.strip_prefix("/api/media/")?;
    (h.len() == 64 && h.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))).then_some(h)
}

/// `/^\/api\/calendar\/(ogt_[A-Za-z0-9_-]{43})\.ics$/`
fn calendar_token(p: &str) -> Option<&str> {
    let t = p.strip_prefix("/api/calendar/")?.strip_suffix(".ics")?;
    (t.len() == 47 && t.starts_with("ogt_") && t[4..].bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')).then_some(t)
}

/// server.js :3760-3840, in its order. A route the table lacks is 501 when Node has it, 404 when not.
pub async fn core_dispatch(sh: Arc<Shared>, peer: SocketAddr, req: hyper::Request<hyper::body::Incoming>) -> Result<Response, Cut> {
    let req = prepare(req.map(Body::new), sh.cfg.body_timeout);
    // 2. the CORS echo goes on every answer
    let origin = req.headers().get(ORIGIN).filter(|o| !o.is_empty()).cloned();
    Ok(echo_origin(route(sh, peer, req).await?, origin))
}

/// Trust boundary T2 (as in P1): a client never sets an `X-MG-*` header. Then step 1, the body deadline.
fn prepare(mut req: Request, timeout: std::time::Duration) -> Request {
    crate::proxy::strip_mg(req.headers_mut());
    req.extensions_mut().insert(BodyDeadline(tokio::time::Instant::now() + timeout));
    req
}

fn echo_origin(mut r: Response, origin: Option<HeaderValue>) -> Response {
    if let Some(o) = origin {
        r.headers_mut().insert("access-control-allow-origin", o);
        r.headers_mut().insert(VARY, HeaderValue::from_static("Origin"));
    }
    r
}

async fn route(sh: Arc<Shared>, peer: SocketAddr, req: Request) -> Result<Response, Cut> {
    // 3. OPTIONS
    if req.method() == Method::OPTIONS {
        return Ok(crate::cors::preflight(&req));
    }
    // 4. a target that does not parse, or a sent path that is not the normalised one
    let sent_target = req.uri().to_string();
    let base = url::Url::parse("http://x").expect("a constant url");
    let Ok(url) = base.join(&sent_target) else { return Ok(body::error_response(400, "bad request")) };
    let sent = sent_target.split('?').next().unwrap_or("");
    if sent.starts_with('/') && sent != url.path() {
        return Ok(body::error_response(400, "bad request"));
    }
    // 5. the parametric paths, mapped onto their template keys
    let path = url.path();
    let (template, param): (Option<&str>, Option<String>) = if let Some(h) = media_hash(path) {
        (Some("/api/media/{hash}"), Some(h.to_owned()))
    } else if let Some(t) = calendar_token(path) {
        (Some("/api/calendar/{token}.ics"), Some(t.to_owned()))
    } else {
        (None, None)
    };
    let key_string = format!("{} {}", req.method(), template.unwrap_or(path));
    // 6. the Rust table. The password routes are not registered at all while PASSWORD_LOGIN is off,
    // so they are 404s here too, ahead of the origin check and the throttle.
    if !sh.cfg.password_login && password::GATED.contains(&key_string.as_str()) {
        return Ok(body::error_response(404, "not found"));
    }
    let Some((key, handler)) = table().get_key_value(key_string.as_str()).map(|(k, h)| (*k, *h)) else {
        // 7. a route Node has is 501, never proxied; anything else is a 404
        return Ok(if node_routes().contains(&key_string) { unported() } else { body::error_response(404, "not found") });
    };
    // 8. and 9.
    if let Some(refused) = crate::csrf::check(&sh, &req, key) {
        return Ok(refused);
    }
    if let Some(refused) = crate::rate_limit::throttle(&sh, &req, key, peer) {
        return Ok(refused);
    }
    // 10. the handler, in a task of its own: a client that hangs up drops this future, and Node runs
    // a request to the end whether anyone is left to answer or not (12.7.7). An HttpError or a
    // panic becomes Node's catch-all answer and log line.
    let ctx = Ctx { sh, req, peer, key, param };
    match tokio::spawn(handler(ctx)).await {
        Ok(Ok(r)) => Ok(r),
        Ok(Err(e)) => body::answer(&e).ok_or(Cut),
        Err(e) => {
            let msg = e.try_into_panic().ok().and_then(|p| p.downcast_ref::<&str>().map(|s| s.to_string()).or_else(|| p.downcast_ref::<String>().cloned())).unwrap_or_default();
            eprintln!("{key} {msg}");
            Ok(body::error_response(500, "server error"))
        }
    }
}

#[cfg(test)]
mod core_tests {
    use super::*;

    #[test]
    fn openapi_lists_the_routes_node_has() {
        let k = node_routes();
        for r in ["GET /api/data", "PUT /api/data", "GET /api/health", "GET /api/media/{hash}", "GET /api/calendar/{token}.ics", "POST /api/login/password"] {
            assert!(k.contains(r), "{r}");
        }
        assert!(!k.contains("GET /api/nope") && !k.contains("HEAD /api/data/rev"));
        assert!(k.len() > 100, "{}", k.len());
    }

    #[test]
    fn parametric_paths_match_node_regexes() {
        let h = "a".repeat(64);
        assert_eq!(media_hash(&format!("/api/media/{h}")), Some(h.as_str()));
        assert_eq!(media_hash(&format!("/api/media/{}", "A".repeat(64))), None);
        assert_eq!(media_hash(&format!("/api/media/{}", "a".repeat(63))), None);
        let t = format!("ogt_{}", "Ab_-".repeat(11).get(..43).unwrap());
        assert_eq!(calendar_token(&format!("/api/calendar/{t}.ics")), Some(t.as_str()));
        assert_eq!(calendar_token(&format!("/api/calendar/{t}x.ics")), None);
        assert_eq!(calendar_token("/api/calendar/ogt_short.ics"), None);
    }

    #[test]
    fn inbound_x_mg_headers_are_stripped_before_routing() {
        let r = Request::builder().header("X-MG-Uid", "u1").header("x-mg-front", "s").header("x-keep", "1").body(Body::empty()).unwrap();
        let r = prepare(r, std::time::Duration::from_secs(1));
        assert!(r.headers().keys().all(|k| !k.as_str().starts_with("x-mg-")));
        assert!(r.headers().contains_key("x-keep") && r.extensions().get::<BodyDeadline>().is_some());
    }

    #[test]
    fn the_table_builds_without_duplicate_keys() {
        assert!(table().contains_key("GET /api/health"));
    }
}
