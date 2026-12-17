//! CORS preflights (A1): server.js :3770-3797. The `Access-Control-Allow-Origin` echo is added to every
//! answer by the dispatcher; this is the rest of the OPTIONS answer. No credentials header, ever.
use axum::body::Body;
use axum::extract::Request;
use axum::http::header::ORIGIN;
use axum::response::Response;

/// The Capacitor WebView origins of the Android and iOS app.
const APP_ORIGINS: [&str; 3] = ["https://localhost", "capacitor://localhost", "http://localhost"];

/// 204 with the allowed methods and headers. Chrome's Private Network Access preflight gets its
/// header only from the app's own WebView origins (#329), so an arbitrary website still cannot
/// reach a LAN-only instance through the visitor's browser.
pub fn preflight(req: &Request) -> Response {
    let h = req.headers();
    let pna = h
        .get("access-control-request-private-network")
        .is_some_and(|v| v.as_bytes().eq_ignore_ascii_case(b"true"))
        && h.get(ORIGIN).and_then(|o| o.to_str().ok()).is_some_and(|o| APP_ORIGINS.contains(&o));
    let mut r = Response::new(Body::empty());
    *r.status_mut() = axum::http::StatusCode::NO_CONTENT;
    let out = r.headers_mut();
    out.insert("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS".parse().unwrap());
    out.insert(
        "access-control-allow-headers",
        "Content-Type, Authorization, CF-Access-Client-Id, CF-Access-Client-Secret, X-OpenGym-Account, If-Match, Content-Encoding".parse().unwrap(),
    );
    out.insert("access-control-max-age", "86400".parse().unwrap());
    if pna {
        out.insert("access-control-allow-private-network", "true".parse().unwrap());
    }
    r
}
