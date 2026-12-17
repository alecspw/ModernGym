//! Front-door configuration: the same env contract as the Node server (docs/SELF_HOSTING.md).
use std::path::PathBuf;
use std::time::Duration;

pub struct Config {
    /// PORT, default 3000 like server.js; 0 lets the OS pick (the tests do).
    pub port: u16,
    /// Directory holding server.js: MG_API_DIR, else the cwd if it has one, else the source tree's api/.
    pub dir: PathBuf,
    /// The node binary: MG_NODE, else `node`.
    pub node: String,
    /// DATA_DIR, default `/data` like server.js: the directory Rust reads (and never writes).
    pub data: PathBuf,
    /// ORIGIN (default http://localhost:8080), read once.
    pub origin: String,
    /// ORIGIN is https: the session cookie is `__Host-gymsid` then (server.js SECURE).
    pub secure: bool,
    /// `--core` or MG_CORE=1: the server of its own, no Node child (HANDOFF-rust-plan.md 12.1).
    pub core: bool,
    /// MG_TEST_COMMIT_DELAY_MS, read once at boot (default 0): `with_state` sleeps this long between
    /// taking the user lock and reading, so the race tests bite every time. Node ignores it.
    #[allow(dead_code)] // read by C3's with_state
    pub test_commit_delay: Duration,
    /// BODY_TIMEOUT_MS, read once at boot: how long a request has to deliver its whole body.
    pub body_timeout: Duration,
    /// PASSWORD_LOGIN: while off, every password route is a plain 404 (Node does not register them).
    pub password_login: bool,
    /// INVITE_ONLY: signups need an invite code.
    pub invite_only: bool,
    /// FIRST_USER_ADMIN: the first profile on an instance with none becomes its admin and owner.
    pub first_user_admin: bool,
    /// ADMIN_UIDS: `split(',').map(trim).filter(Boolean)`.
    pub admin_uids: Vec<String>,
}

/// The image that still has what `--core` leaves out.
const NODE_IMAGE: &str = "ghcr.io/alecspw/moderngym-api";

/// server.js `/^(1|true|yes|on)$/i.test(process.env.X || "")`.
pub fn truthy(k: &str) -> bool {
    std::env::var(k).is_ok_and(|v| ["1", "true", "yes", "on"].iter().any(|t| v.eq_ignore_ascii_case(t)))
}

/// What the core image does not have (12.1): setting any of these there is a mistake to refuse
/// at boot, not to ignore. Returns the variable that names the feature.
fn refused_in_core() -> Option<&'static str> {
    let set = |k: &str| non_empty(k).is_some_and(|v| !v.trim().is_empty());
    let list_on = |k: &str| non_empty(k).is_some_and(|v| v.split(|c: char| c.is_whitespace() || c == ',').any(|s| !s.is_empty()));
    // library/config.js: LIBRARY on (on|1|true|yes) unless SHARING is off
    let lib_on = |k: &str| non_empty(k).is_some_and(|v| ["on", "1", "true", "yes"].iter().any(|t| v.trim().eq_ignore_ascii_case(t)));
    let sharing_off = non_empty("SHARING").is_some_and(|v| ["off", "0", "false", "no"].iter().any(|t| v.trim().eq_ignore_ascii_case(t)));
    if truthy("TRAINERS") {
        Some("TRAINERS")
    } else if lib_on("LIBRARY") && !sharing_off {
        Some("LIBRARY")
    } else if list_on("INTEGRATIONS") {
        Some("INTEGRATIONS")
    } else if set("OIDC_ISSUER") {
        Some("OIDC_ISSUER")
    } else if set("OIDC_CLIENT_ID") {
        Some("OIDC_CLIENT_ID")
    } else if truthy("ADMIN_DATA_VIEW") {
        Some("ADMIN_DATA_VIEW")
    } else {
        None
    }
}

impl Config {
    pub fn from_env() -> Result<Config, String> {
        let port = match std::env::var("PORT") {
            Ok(p) if !p.is_empty() => p.parse().map_err(|_| format!("PORT is not a port number: {p}"))?,
            _ => 3000,
        };
        let has_server = |d: &PathBuf| d.join("server.js").is_file();
        let dir = std::env::var_os("MG_API_DIR")
            .map(PathBuf::from)
            .or_else(|| std::env::current_dir().ok().filter(has_server))
            .unwrap_or_else(|| PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../..")));
        let node = std::env::var("MG_NODE").unwrap_or_else(|_| "node".into());
        let data = PathBuf::from(non_empty("DATA_DIR").unwrap_or_else(|| "/data".into()));
        let origin = non_empty("ORIGIN").unwrap_or_else(|| "http://localhost:8080".into());
        let secure = origin.get(..6).is_some_and(|p| p.eq_ignore_ascii_case("https:"));
        let core_env = match std::env::var("MG_CORE") {
            Err(std::env::VarError::NotPresent) => false,
            Ok(v) if v.is_empty() || v == "0" => false,
            Ok(v) if v == "1" => true,
            Ok(v) => return Err(format!("MG_CORE must be empty, 0 or 1, not {v:?}")),
            Err(_) => return Err("MG_CORE must be empty, 0 or 1".into()),
        };
        let core = std::env::args().any(|a| a == "--core") || core_env;
        if core && let Some(var) = refused_in_core() {
            return Err(format!("--core does not support {var}: the core image has no such feature yet. Use the Node image, {NODE_IMAGE}, for it"));
        }
        // capped at a second: a typo must not turn every state write into a stall
        let test_commit_delay = Duration::from_millis(non_empty("MG_TEST_COMMIT_DELAY_MS").and_then(|v| v.parse::<u64>().ok()).unwrap_or(0).min(1000));
        let body_timeout = crate::body::body_timeout();
        let admin_uids = std::env::var("ADMIN_UIDS").unwrap_or_default().split(',').map(|s| crate::session::js_trim(s).to_owned()).filter(|s| !s.is_empty()).collect();
        Ok(Config {
            port, dir, node, data, origin, secure, core, test_commit_delay, body_timeout,
            password_login: truthy("PASSWORD_LOGIN"), invite_only: truthy("INVITE_ONLY"), first_user_admin: truthy("FIRST_USER_ADMIN"), admin_uids,
        })
    }
}

#[cfg(test)]
impl Config {
    /// A core config over one directory, for the unit tests.
    pub fn for_data(data: &std::path::Path) -> Config {
        Config { port: 0, dir: PathBuf::new(), node: "node".into(), data: data.to_path_buf(), origin: "http://localhost:8080".into(), secure: false, core: true, test_commit_delay: Duration::ZERO, body_timeout: Duration::from_secs(300), password_login: true, invite_only: false, first_user_admin: false, admin_uids: vec![] }
    }
}

/// `process.env.X || default`: an empty value counts as unset.
fn non_empty(k: &str) -> Option<String> {
    std::env::var(k).ok().filter(|v| !v.is_empty())
}

/// 32 random bytes as hex: the per-boot secret shared with the child.
pub fn secret() -> String {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).expect("the OS random source");
    b.iter().map(|x| format!("{x:02x}")).collect()
}
