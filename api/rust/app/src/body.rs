//! Request plumbing for the core routes: server.js `readBody`, `json()` and the catch-all, ported
//! (HANDOFF-rust-plan.md 12.7.7). Each status and body is copied from Node.
use std::io::Read;
use std::time::Duration;

use axum::body::Body;
use axum::extract::Request;
use axum::http::StatusCode;
use axum::http::header::{CONTENT_ENCODING, CONTENT_TYPE};
use axum::response::Response;
use http_body_util::BodyExt;
use serde_json::{Map, Value};
use tokio::time::Instant;

/// server.js MAX_BODY, on the wire and again after inflating.
pub const MAX_BODY: usize = 5 * 1024 * 1024;
/// Deepest JSON a body may nest (plan 9a): deeper is `BodyError::TooDeep`, which the route maps.
pub const BODY_DEPTH: usize = 4096;

/// server.js `HttpError`: the catch-all answers it with `{"error": message}` and does not log it.
/// `Abort` is Node's `socket.destroy()`: the connection is cut and nothing is answered.
#[derive(Debug)]
pub enum HttpError {
    Status(StatusCode, String),
    Abort,
}

impl HttpError {
    pub fn new(status: u16, message: &str) -> HttpError {
        HttpError::Status(StatusCode::from_u16(status).expect("a valid status"), message.to_owned())
    }
}

/// Why `read_json` gave nothing. `TooDeep` stays separate because each route has its own answer.
#[derive(Debug)]
pub enum BodyError {
    Http(HttpError),
    TooDeep,
}

impl From<HttpError> for BodyError {
    fn from(e: HttpError) -> BodyError {
        BodyError::Http(e)
    }
}

/// A route that has no answer of its own for a body this deep: Node's JSON.parse would not have
/// refused it, but nothing can use it, so it is a bad body.
impl From<BodyError> for HttpError {
    fn from(e: BodyError) -> HttpError {
        match e {
            BodyError::Http(h) => h,
            BodyError::TooDeep => HttpError::new(400, "invalid json"),
        }
    }
}

/// When the request's whole body must have arrived (server.js `bodyDeadline`, BODY_TIMEOUT_MS);
/// the dispatcher puts it in the request's extensions.
#[derive(Clone, Copy)]
pub struct BodyDeadline(pub Instant);

/// server.js `Math.max(50, +(BODY_TIMEOUT_MS || 300000) || 300000)`; read once at boot (`Config`).
pub fn body_timeout() -> Duration {
    let ms = std::env::var("BODY_TIMEOUT_MS").ok().and_then(|v| v.parse::<f64>().ok()).filter(|v| *v != 0.0 && v.is_finite()).unwrap_or(300_000.0);
    Duration::from_millis(ms.max(50.0) as u64)
}

#[derive(Clone, Copy, Default)]
pub struct ReadOpts {
    /// The route takes a body sent with `Content-Encoding: gzip` (PUT /api/data).
    pub gzip: bool,
}

/// server.js `json(res, code, obj, extraHeaders)`.
pub fn json(status: u16, obj: &Value) -> Response {
    let mut r = Response::new(Body::from(jsjson::to_compact(obj)));
    *r.status_mut() = StatusCode::from_u16(status).expect("a valid status");
    let h = r.headers_mut();
    h.insert(CONTENT_TYPE, "application/json".parse().unwrap());
    h.insert("cache-control", "no-store".parse().unwrap());
    r
}

pub fn error_response(status: u16, message: &str) -> Response {
    json(status, &Value::Object(Map::from_iter([("error".to_owned(), Value::String(message.to_owned()))])))
}

/// The catch-all's answer to an `HttpError`; `None` = cut the connection.
pub fn answer(e: &HttpError) -> Option<Response> {
    match e {
        HttpError::Status(s, m) => Some(error_response(s.as_u16(), m)),
        HttpError::Abort => None,
    }
}

fn gunzip(raw: &[u8]) -> Result<Vec<u8>, HttpError> {
    let mut out = Vec::new();
    // stop inflating at the cap: a few KB that unzip past it cost 5 MiB at most
    match flate2::read::MultiGzDecoder::new(raw).take(MAX_BODY as u64 + 1).read_to_end(&mut out) {
        Ok(_) if out.len() > MAX_BODY => Err(HttpError::new(413, "body too large")),
        Ok(_) => Ok(out),
        Err(_) => Err(HttpError::new(400, "invalid gzip")),
    }
}

/// `/^application\/json\s*(;|$)/i`
fn is_json_type(v: &str) -> bool {
    let b = v.as_bytes();
    let m = b"application/json";
    if b.len() < m.len() || !b[..m.len()].eq_ignore_ascii_case(m) {
        return false;
    }
    // JS `\s` is wider than ASCII whitespace, but only ASCII ever appears in a Content-Type value
    let rest = v[m.len()..].trim_start_matches(|c: char| c.is_ascii_whitespace() || c == '\u{b}');
    rest.is_empty() || rest.starts_with(';')
}

/// server.js `readBody`: the 5 MiB cap (also after inflating), 415 for other types and encodings,
/// the body deadline, `400 invalid json` for anything that is not an object. An empty body is `{}`.
pub async fn read_json(req: &mut Request, opts: ReadOpts) -> Result<Value, BodyError> {
    let deadline = req.extensions().get::<BodyDeadline>().map(|d| d.0);
    let mut body = std::mem::take(req.body_mut());
    let (mut size, mut over) = (0usize, false);
    let mut raw: Vec<u8> = Vec::new();
    loop {
        let next = body.frame();
        let frame = match deadline {
            Some(d) => tokio::time::timeout_at(d, next).await.map_err(|_| HttpError::Abort)?,
            None => next.await,
        };
        match frame {
            None => break,
            // a browser hanging up mid-body: nobody is left to answer
            Some(Err(_)) => return Err(HttpError::Abort.into()),
            Some(Ok(f)) => {
                let Ok(d) = f.into_data() else { continue };
                size += d.len();
                if over {
                    // The 413 is on its way; the rest is read and thrown away, because closing with unread
                    // bytes makes the kernel send a reset that can eat the answer. A client that keeps
                    // streaming past twice the cap is not a mistaken one, and is cut off.
                    if size > 2 * MAX_BODY {
                        return Err(HttpError::Abort.into());
                    }
                } else if size > MAX_BODY {
                    over = true;
                    raw = Vec::new();
                } else {
                    raw.extend_from_slice(&d);
                }
            }
        }
    }
    if over {
        return Err(HttpError::new(413, "body too large").into());
    }
    if raw.is_empty() {
        return Ok(Value::Object(Map::new()));
    }
    let ctype = req.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("");
    if !is_json_type(ctype) {
        return Err(HttpError::new(415, "content-type must be application/json").into());
    }
    if opts.gzip {
        let enc = req.headers().get(CONTENT_ENCODING).and_then(|v| v.to_str().ok()).unwrap_or("").trim().to_ascii_lowercase();
        if enc == "gzip" {
            raw = gunzip(&raw)?;
        } else if !enc.is_empty() && enc != "identity" {
            return Err(HttpError::new(415, "content-encoding must be gzip or none").into());
        }
    }
    match jsjson::parse(&raw, BODY_DEPTH) {
        Err(jsjson::ParseError::TooDeep) => Err(BodyError::TooDeep),
        Err(jsjson::ParseError::Invalid) => Err(HttpError::new(400, "invalid json").into()),
        Ok(v @ Value::Object(_)) => Ok(v),
        Ok(_) => Err(HttpError::new(400, "invalid json").into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn req(ctype: Option<&str>, enc: Option<&str>, body: Vec<u8>) -> Request {
        let mut b = Request::builder().method("PUT").uri("/api/data");
        if let Some(c) = ctype {
            b = b.header("content-type", c);
        }
        if let Some(e) = enc {
            b = b.header("content-encoding", e);
        }
        b.body(Body::from(body)).unwrap()
    }
    async fn read(mut r: Request, gzip: bool) -> Result<Value, BodyError> {
        read_json(&mut r, ReadOpts { gzip }).await
    }
    fn status(e: BodyError) -> (u16, String) {
        match HttpError::from(e) {
            HttpError::Status(s, m) => (s.as_u16(), m),
            HttpError::Abort => (0, "abort".into()),
        }
    }
    fn gz(b: &[u8]) -> Vec<u8> {
        let mut e = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        e.write_all(b).unwrap();
        e.finish().unwrap()
    }

    #[tokio::test]
    async fn objects_only_and_empty_is_empty_object() {
        let j = Some("application/json; charset=utf-8");
        assert_eq!(read(req(j, None, b"{\"a\":1}".to_vec()), false).await.unwrap()["a"], 1);
        assert_eq!(read(req(None, None, vec![]), false).await.unwrap(), Value::Object(Map::new()));
        for bad in ["[1]", "null", "5", "\"x\"", "{", ""] {
            if bad.is_empty() {
                continue;
            }
            assert_eq!(status(read(req(j, None, bad.as_bytes().to_vec()), false).await.unwrap_err()), (400, "invalid json".into()), "{bad}");
        }
    }

    #[tokio::test]
    async fn content_type_and_encoding_are_checked() {
        assert_eq!(status(read(req(Some("text/plain"), None, b"{}".to_vec()), false).await.unwrap_err()).0, 415);
        assert_eq!(status(read(req(None, None, b"{}".to_vec()), false).await.unwrap_err()).0, 415);
        assert!(read(req(Some("Application/JSON ;x=1"), None, b"{}".to_vec()), false).await.is_ok());
        assert_eq!(status(read(req(Some("application/jsonx"), None, b"{}".to_vec()), false).await.unwrap_err()).0, 415);
        let j = Some("application/json");
        // gzip only on a route that asks; elsewhere the header is ignored and the bytes are not JSON
        assert_eq!(status(read(req(j, Some("gzip"), gz(b"{\"a\":1}")), false).await.unwrap_err()), (400, "invalid json".into()));
        assert_eq!(read(req(j, Some("GZIP"), gz(b"{\"a\":1}")), true).await.unwrap()["a"], 1);
        // Node inflates every gzip member: two members are one body
        let two = [gz(b"{\"a\":"), gz(b"1}")].concat();
        assert_eq!(read(req(j, Some("gzip"), two), true).await.unwrap()["a"], 1);
        assert_eq!(status(read(req(j, Some("br"), b"{}".to_vec()), true).await.unwrap_err()), (415, "content-encoding must be gzip or none".into()));
        assert!(read(req(j, Some("identity"), b"{}".to_vec()), true).await.is_ok());
        assert_eq!(status(read(req(j, Some("gzip"), b"not gzip".to_vec()), true).await.unwrap_err()), (400, "invalid gzip".into()));
    }

    #[tokio::test]
    async fn the_cap_holds_on_the_wire_and_after_inflating() {
        let j = Some("application/json");
        let big = vec![b' '; MAX_BODY + 1];
        assert_eq!(status(read(req(j, None, big), false).await.unwrap_err()), (413, "body too large".into()));
        // a few KB on the wire that inflate past the cap
        let mut bomb = b"{\"x\":\"".to_vec();
        bomb.extend(std::iter::repeat_n(b'a', MAX_BODY + 10));
        bomb.extend_from_slice(b"\"}");
        let z = gz(&bomb);
        assert!(z.len() < 100_000);
        assert_eq!(status(read(req(j, Some("gzip"), z), true).await.unwrap_err()), (413, "body too large".into()));
    }

    #[test]
    fn depth_4096_passes_and_4097_is_too_deep() {
        // deep JSON recurses, as in the server (32 MiB worker stacks); the test thread's 2 MiB is too small
        std::thread::Builder::new().stack_size(32 << 20).spawn(|| {
            let rt = tokio::runtime::Builder::new_current_thread().build().unwrap();
            let j = Some("application/json");
            let nest = |n: usize| format!("{{\"a\":{}1{}}}", "[".repeat(n - 1), "]".repeat(n - 1)).into_bytes();
            assert!(rt.block_on(read(req(j, None, nest(4096)), false)).is_ok());
            assert!(matches!(rt.block_on(read(req(j, None, nest(4097)), false)), Err(BodyError::TooDeep)));
        }).unwrap().join().unwrap();
    }

    #[tokio::test]
    async fn a_body_that_misses_its_deadline_cuts_the_connection() {
        let mut r = Request::builder().method("POST").uri("/x").header("content-type", "application/json")
            .body(Body::from_stream(futures_util::stream::pending::<Result<Vec<u8>, std::io::Error>>())).unwrap();
        r.extensions_mut().insert(BodyDeadline(Instant::now() + Duration::from_millis(50)));
        assert!(matches!(read_json(&mut r, ReadOpts::default()).await, Err(BodyError::Http(HttpError::Abort))));
    }
}
