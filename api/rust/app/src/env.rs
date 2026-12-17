//! Front-door configuration: the same env contract as the Node server (docs/SELF_HOSTING.md).
use std::path::PathBuf;

pub struct Config {
    /// PORT, default 3000 like server.js; 0 lets the OS pick (the tests do).
    pub port: u16,
    /// Directory holding server.js: MG_API_DIR, else the cwd if it has one, else the source tree's api/.
    pub dir: PathBuf,
    /// The node binary: MG_NODE, else `node`.
    pub node: String,
    /// DATA_DIR, default `/data` like server.js: the directory Rust reads (and never writes).
    pub data: PathBuf,
    /// ORIGIN is https: the session cookie is `__Host-gymsid` then (server.js SECURE).
    pub secure: bool,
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
        Ok(Config { port, dir, node, data, secure })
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
