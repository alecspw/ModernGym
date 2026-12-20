//! Streaming reverse proxy to the Node child. Bodies are never buffered (a 30-minute video upload
//! streams through) and no timeout is shorter than Node's own.
use axum::http::Method;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{ConnectInfo, Request, State};
use axum::http::header::{CONNECTION, HOST};
use axum::http::{HeaderMap, HeaderName, HeaderValue, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use hyper_util::client::legacy::Client;
use hyper_util::client::legacy::connect::HttpConnector;
use hyper_util::rt::TokioExecutor;

#[derive(Clone)]
pub struct Front {
    client: Client<HttpConnector, Body>,
    port: u16,
    secret: Arc<str>,
    pub local: Arc<crate::routes::Local>,
}

impl Front {
    pub fn new(port: u16, secret: &str, local: crate::routes::Local) -> Front {
        let client = Client::builder(TokioExecutor::new())
            // Node closes an idle keep-alive socket after 5 s; recycle ours first so a request
            // never lands on a socket that is just being closed.
            .pool_idle_timeout(Duration::from_secs(4))
            .build(HttpConnector::new());
        Front { client, port, secret: secret.into(), local: Arc::new(local) }
    }
}

const HOP: [&str; 8] = [
    "connection", "keep-alive", "proxy-connection", "proxy-authenticate", "proxy-authorization", "te", "trailer",
    "upgrade",
];

fn drop_hop(h: &mut HeaderMap) {
    let named: Vec<String> = h
        .get_all(CONNECTION)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|s| s.split(','))
        .map(|s| s.trim().to_ascii_lowercase())
        .collect();
    for n in HOP.iter().copied().chain(named.iter().map(String::as_str)) {
        if let Ok(n) = HeaderName::from_bytes(n.as_bytes()) {
            h.remove(n);
        }
    }
}

/// Trust boundary T2: a client never gets to set an `X-MG-*` header.
pub fn strip_mg(h: &mut HeaderMap) {
    let bad: Vec<HeaderName> = h.keys().filter(|k| k.as_str().starts_with("x-mg-")).cloned().collect();
    for k in bad {
        h.remove(k);
    }
}

/// The peer as Node's `socket.remoteAddress` would give it on its dual-stack listener.
pub fn peer_string(ip: IpAddr) -> String {
    match ip {
        IpAddr::V4(v4) => format!("::ffff:{v4}"),
        IpAddr::V6(v6) => v6.to_string(),
    }
}

fn bad_gateway(why: &str) -> Response {
    let body = format!(r#"{{"error":"the api is not answering ({why})","code":"bad_gateway"}}"#);
    (StatusCode::BAD_GATEWAY, [("content-type", "application/json")], body).into_response()
}

pub async fn proxy(State(f): State<Front>, ConnectInfo(peer): ConnectInfo<SocketAddr>, req: Request) -> Response {
    let (mut parts, body) = req.into_parts();
    if !parts.headers.contains_key(HOST)
        && let Some(a) = parts.uri.authority()
        && let Ok(v) = HeaderValue::from_str(a.as_str())
    {
        parts.headers.insert(HOST, v);
    }
    drop_hop(&mut parts.headers);
    parts.headers.remove("expect"); // the server side already answered the 100-continue
    strip_mg(&mut parts.headers);
    parts.headers.insert("x-mg-front", HeaderValue::from_str(&f.secret).expect("hex"));
    parts.headers.insert("x-mg-peer", HeaderValue::from_str(&peer_string(peer.ip())).expect("ascii"));
    let pq = parts.uri.path_and_query().map_or("/", |p| p.as_str());
    parts.uri = match format!("http://127.0.0.1:{}{pq}", f.port).parse::<Uri>() {
        Ok(u) => u,
        Err(_) => return StatusCode::BAD_REQUEST.into_response(),
    };
    // A GET or HEAD has no body to lose, so one that fails on a pooled socket Node has just cut
    // (after it refused an oversized upload, say) is sent once more on a fresh one.
    let again = (parts.method == Method::GET || parts.method == Method::HEAD).then(|| {
        let mut r = Request::new(Body::empty());
        *r.method_mut() = parts.method.clone();
        *r.uri_mut() = parts.uri.clone();
        *r.version_mut() = parts.version;
        *r.headers_mut() = parts.headers.clone();
        r
    });
    let mut res = f.client.request(Request::from_parts(parts, body)).await;
    if res.is_err()
        && let Some(r) = again
    {
        res = f.client.request(r).await;
    }
    match res {
        Ok(resp) => {
            let (mut p, b) = resp.into_parts();
            drop_hop(&mut p.headers);
            Response::from_parts(p, Body::new(b))
        }
        Err(e) => bad_gateway(&e.to_string().replace('"', "'")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_every_x_mg_header_any_case() {
        let mut h = HeaderMap::new();
        for (k, v) in [("X-MG-Front", "x"), ("x-mg-peer", "1.2.3.4"), ("X-Mg-Uid", "u"), ("x-mgx", "keep"), ("cookie", "c")] {
            h.append(HeaderName::from_bytes(k.as_bytes()).unwrap(), v.parse().unwrap());
        }
        h.append("x-mg-peer", "second".parse().unwrap());
        strip_mg(&mut h);
        assert_eq!(h.len(), 2);
        assert!(h.contains_key("x-mgx") && h.contains_key("cookie"));
    }

    #[test]
    fn hop_headers_named_by_connection_go() {
        let mut h = HeaderMap::new();
        h.insert("connection", "close, x-foo".parse().unwrap());
        h.insert("x-foo", "1".parse().unwrap());
        h.insert("x-bar", "1".parse().unwrap());
        drop_hop(&mut h);
        assert_eq!(h.len(), 1);
    }

    #[test]
    fn peer_matches_node_dual_stack() {
        assert_eq!(peer_string("10.0.0.5".parse().unwrap()), "::ffff:10.0.0.5");
        assert_eq!(peer_string("::1".parse().unwrap()), "::1");
    }
}
