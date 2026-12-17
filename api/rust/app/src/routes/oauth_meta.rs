//! The four OAuth discovery documents (`GET /.well-known/...`), which server.js serves only with
//! MCP on and builds from ORIGIN and BASE_PATH alone (oauth.js `authServerMetadata`,
//! `protectedResourceMetadata`). Fixed at boot, so they are rendered once here; with MCP off Node
//! has no such routes and every one of them goes to Node (its 404).
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use serde_json::{Map, Value};

use super::json_response;
use crate::session::js_trim;

/// oauth.js SCOPES: tokens.js TOKEN_CATEGORIES flattened, `apply` categories giving both levels.
/// `tests::matches_node` runs oauth.js and fails when this list drifts from it.
const SCOPES: [&str; 9] = [
    "workouts:view",
    "workouts:apply",
    "plans:view",
    "plans:apply",
    "bodyweight:view",
    "bodyweight:apply",
    "measurements:view",
    "measurements:apply",
    "notes:view",
];
const DOCS: &str = "https://github.com/DuarteSantos8/openGym/blob/main/docs/MCP_REMOTE.md";

pub struct OauthMeta {
    /// server.js APP_BASE: BASE_PATH trimmed, trailing slashes dropped, a leading one added.
    base: String,
    server: Vec<u8>,
    resource: Vec<u8>,
}

/// server.js APP_BASE from the raw BASE_PATH value.
fn app_base(raw: Option<&str>) -> String {
    let b = js_trim(raw.unwrap_or("")).trim_end_matches('/');
    if b.is_empty() || b.starts_with('/') { b.to_owned() } else { format!("/{b}") }
}

fn strs(v: &[&str]) -> Value {
    Value::Array(v.iter().map(|s| Value::from(*s)).collect())
}

fn obj(pairs: Vec<(&str, Value)>) -> Value {
    Value::Object(Map::from_iter(pairs.into_iter().map(|(k, v)| (k.to_owned(), v))))
}

/// oauth.js `authServerMetadata(issuer)`, key order included.
fn server_doc(issuer: &str) -> Value {
    let mut scopes = SCOPES.to_vec();
    scopes.push("offline_access");
    obj(vec![
        ("issuer", issuer.into()),
        ("authorization_endpoint", format!("{issuer}/api/oauth/authorize").into()),
        ("token_endpoint", format!("{issuer}/api/oauth/token").into()),
        ("registration_endpoint", format!("{issuer}/api/oauth/register").into()),
        ("revocation_endpoint", format!("{issuer}/api/oauth/revoke").into()),
        ("response_types_supported", strs(&["code"])),
        ("grant_types_supported", strs(&["authorization_code", "refresh_token"])),
        ("code_challenge_methods_supported", strs(&["S256"])),
        ("token_endpoint_auth_methods_supported", strs(&["none"])),
        ("revocation_endpoint_auth_methods_supported", strs(&["none"])),
        ("scopes_supported", strs(&scopes)),
        ("client_id_metadata_document_supported", true.into()),
        ("authorization_response_iss_parameter_supported", true.into()),
        ("service_documentation", DOCS.into()),
    ])
}

/// oauth.js `protectedResourceMetadata(issuer)` with its default `/mcp`.
fn resource_doc(issuer: &str) -> Value {
    obj(vec![
        ("resource", format!("{issuer}/mcp").into()),
        ("authorization_servers", strs(&[issuer])),
        ("scopes_supported", strs(&SCOPES)),
        ("bearer_methods_supported", strs(&["header"])),
        ("resource_name", "ModernGym".into()),
        ("resource_documentation", DOCS.into()),
    ])
}

impl OauthMeta {
    /// `origin` is ORIGIN as Node reads it (`|| default`), `base_path` the raw BASE_PATH.
    pub fn new(origin: &str, base_path: Option<&str>) -> OauthMeta {
        let base = app_base(base_path);
        // server.js APP_ORIGIN = ORIGIN.replace(/\/+$/, '') + APP_BASE
        let issuer = format!("{}{base}", origin.trim_end_matches('/'));
        OauthMeta { server: jsjson::to_compact(&server_doc(&issuer)), resource: jsjson::to_compact(&resource_doc(&issuer)), base }
    }

    /// From the env the Node child gets too; `None` when MCP is off (Node has no such routes).
    pub fn from_env(origin: &str) -> Option<OauthMeta> {
        crate::env::truthy("MCP").then(|| OauthMeta::new(origin, std::env::var("BASE_PATH").ok().as_deref()))
    }

    /// server.js `wellKnownPath`: the documents under BASE_PATH are the ones at the root.
    fn unprefixed<'a>(&self, p: &'a str) -> std::borrow::Cow<'a, str> {
        if !self.base.is_empty() && p.starts_with("/.well-known/") {
            for doc in ["oauth-authorization-server", "openid-configuration", "oauth-protected-resource"] {
                let at = format!("/.well-known/{doc}{}", self.base);
                if p == at {
                    return format!("/.well-known/{doc}").into();
                }
                if p.strip_prefix(at.as_str()) == Some("/mcp") {
                    return format!("/.well-known/{doc}/mcp").into();
                }
            }
        }
        p.into()
    }

    /// The document for a path, as Node's route table would pick it.
    fn doc(&self, path: &str) -> Option<&[u8]> {
        match &*self.unprefixed(path) {
            "/.well-known/oauth-authorization-server" | "/.well-known/openid-configuration" => Some(&self.server),
            "/.well-known/oauth-protected-resource" | "/.well-known/oauth-protected-resource/mcp" => Some(&self.resource),
            _ => None,
        }
    }

    pub fn answer(&self, path: &str, headers: &HeaderMap) -> Option<Response> {
        let body = self.doc(path)?;
        json_response(StatusCode::OK, axum::body::Bytes::copy_from_slice(body), headers)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_path_is_read_as_server_js_reads_it() {
        assert_eq!(app_base(None), "");
        assert_eq!(app_base(Some("  ")), "");
        assert_eq!(app_base(Some("/")), "");
        assert_eq!(app_base(Some(" gym// ")), "/gym");
        assert_eq!(app_base(Some("/a/b/")), "/a/b");
    }

    #[test]
    fn paths_map_like_well_known_path() {
        let m = OauthMeta::new("https://x.test/", Some("gym"));
        assert!(std::ptr::eq(m.doc("/.well-known/openid-configuration/gym").unwrap(), m.server.as_slice()));
        assert!(std::ptr::eq(m.doc("/.well-known/oauth-protected-resource/gym/mcp").unwrap(), m.resource.as_slice()));
        assert!(m.doc("/.well-known/oauth-protected-resource/mcp").is_some());
        // mapped, but Node has no route for it
        assert!(m.doc("/.well-known/oauth-authorization-server/gym/mcp").is_none());
        assert!(m.doc("/.well-known/oauth-protected-resource/other").is_none());
        let root = OauthMeta::new("http://localhost:8080", None);
        assert!(root.doc("/.well-known/openid-configuration/gym").is_none());
    }

    /// Parity: the documents byte for byte against oauth.js itself, for a spread of ORIGIN and
    /// BASE_PATH values (needs `node` on PATH, as the front-door tests do).
    #[test]
    #[allow(clippy::disallowed_methods)] // reading node's answer in a test
    fn matches_node() {
        let api = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
        let cases: [(&str, Option<&str>); 6] = [
            ("http://localhost:8080", None),
            ("https://gym.example.com/", Some("/gym/")),
            ("https://gym.example.com///", Some(" sub/dir ")),
            ("http://[::1]:3000", Some("")),
            ("https://xn--gym-pla.example", Some("/ä \"q\"")),
            ("https://a.test", Some("\u{2028}/x\u{2028}")),
        ];
        let script = r#"
import { pathToFileURL } from 'node:url';
const oauth = await import(pathToFileURL(process.argv[1] + '/oauth.js'));
const out = [];
for (const [origin, bp] of JSON.parse(process.argv[2])) {
  const BASE_PATH = String(bp ?? '').trim().replace(/\/+$/, '');
  const APP_BASE = BASE_PATH && !BASE_PATH.startsWith('/') ? '/' + BASE_PATH : BASE_PATH;
  const issuer = origin.replace(/\/+$/, '') + APP_BASE;
  out.push(JSON.stringify(oauth.authServerMetadata(issuer)), JSON.stringify(oauth.protectedResourceMetadata(issuer)));
}
process.stdout.write(JSON.stringify(out));
"#;
        let arg = serde_json::to_string(&cases.iter().map(|(o, b)| (o, b)).collect::<Vec<_>>()).unwrap();
        let o = std::process::Command::new("node").args(["--input-type=module", "-e", script, api, &arg]).output().expect("node on PATH");
        assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stderr));
        let want: Vec<String> = serde_json::from_slice(&o.stdout).unwrap();
        for (i, (origin, bp)) in cases.iter().enumerate() {
            let m = OauthMeta::new(origin, *bp);
            assert_eq!(String::from_utf8(m.server.clone()).unwrap(), want[2 * i], "{origin} {bp:?}");
            assert_eq!(String::from_utf8(m.resource.clone()).unwrap(), want[2 * i + 1], "{origin} {bp:?}");
        }
    }
}
