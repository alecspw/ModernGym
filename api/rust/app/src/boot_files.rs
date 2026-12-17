//! The two files server.js makes at boot when they are missing: `secret` (the session HMAC key,
//! 32 random bytes as hex, 0600) and `vapid.json` (a P-256 Web Push key pair, 0600), plus the
//! best-effort chmod of the files that hold secrets. Read once; kept for the life of the process.
use std::io::Write;
use std::path::Path;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use p256::elliptic_curve::sec1::ToEncodedPoint;
use serde_json::{Map, Value};

use crate::durable;
use crate::session::js_trim;

#[derive(Default, Debug)]
pub struct Files {
    /// `fs.readFileSync(secret, 'utf8').trim()`
    pub secret: String,
    /// base64url of the 65-byte uncompressed point, as web-push writes it.
    pub vapid_public: String,
    /// base64url of the 32-byte scalar.
    pub vapid_private: String,
}

/// server.js `lock`: 0600 on the files that hold secrets, best effort (a bind mount may say no).
fn lock_down(data: &Path) {
    #[cfg(unix)]
    for f in ["secret", "db.json", "coach.json", "audit.log"] {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(data.join(f), std::fs::Permissions::from_mode(0o600));
    }
    #[cfg(not(unix))]
    let _ = data;
}

fn random32() -> [u8; 32] {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).expect("the OS random source");
    b
}

/// `webpush.generateVAPIDKeys()`
fn generate_vapid() -> (String, String) {
    let sk = loop {
        // a scalar outside the curve order is refused (odds 2^-32): draw again
        if let Ok(k) = p256::SecretKey::from_slice(&random32()) {
            break k;
        }
    };
    let public = sk.public_key().to_encoded_point(false);
    (URL_SAFE_NO_PAD.encode(public.as_bytes()), URL_SAFE_NO_PAD.encode(sk.to_bytes()))
}

/// What `setVapidDetails` checks of a pair, which makes server.js refuse to boot on a bad one.
fn vapid_valid(public: &str, private: &str) -> bool {
    let len = |s: &str| URL_SAFE_NO_PAD.decode(s).map(|b| b.len()).ok();
    len(public) == Some(65) && len(private) == Some(32)
}

fn read_vapid(file: &Path) -> Option<Value> {
    jsjson::parse(&std::fs::read(file).ok()?, 100).ok()
}

/// Make `file` with these bytes unless it exists: `create_new`, flushed, then the directory. `Ok(true)`
/// when this call made it, `Ok(false)` when it was already there (made by another process in between).
fn create_new(file: &Path, bytes: &[u8]) -> std::io::Result<bool> {
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    #[allow(clippy::disallowed_methods)] // a file that must not replace an existing one: durable::write renames over it
    let mut f = match o.open(file) {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => return Ok(false),
        Err(e) => return Err(e),
    };
    f.write_all(bytes)?;
    f.sync_all()?;
    if let Some(dir) = file.parent() {
        durable::sync_dir(dir);
    }
    Ok(true)
}

/// Read, or make-then-keep, the two boot files. Any trouble other than "not there" refuses the boot.
pub fn init(data: &Path) -> Result<Files, String> {
    lock_down(data);
    let secret_file = data.join("secret");
    let there = |f: &Path| f.try_exists().map_err(|e| format!("cannot look for {}: {e}", f.display()));
    if !there(&secret_file)? {
        let hex: String = random32().iter().map(|b| format!("{b:02x}")).collect();
        create_new(&secret_file, hex.as_bytes()).map_err(|e| format!("cannot write {}: {e}", secret_file.display()))?;
    }
    let secret = js_trim(&String::from_utf8_lossy(&std::fs::read(&secret_file).map_err(|e| format!("cannot read {}: {e}", secret_file.display()))?)).to_owned();
    if secret.is_empty() {
        return Err(format!("{} is empty: restore it or delete it to make a new one (signs everyone out)", secret_file.display()));
    }

    let vapid_file = data.join("vapid.json");
    if !there(&vapid_file)? {
        let (a, b) = generate_vapid();
        let mut o = Map::new();
        o.insert("publicKey".into(), a.into());
        o.insert("privateKey".into(), b.into());
        create_new(&vapid_file, &jsjson::to_compact(&Value::Object(o))).map_err(|e| format!("cannot write {}: {e}", vapid_file.display()))?;
    }
    let bad = || format!("{} holds keys web push cannot use: restore it or delete it to make new ones (every push subscription stops working)", vapid_file.display());
    let v = read_vapid(&vapid_file).ok_or_else(bad)?;
    let s = |k: &str| v.get(k).and_then(Value::as_str).map(str::to_owned);
    match (s("publicKey"), s("privateKey")) {
        (Some(a), Some(b)) if vapid_valid(&a, &b) => Ok(Files { secret, vapid_public: a, vapid_private: b }),
        _ => Err(bad()),
    }
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // tests read the files they made
mod tests {
    use super::*;
    use crate::durable::test_util::scratch;

    #[test]
    fn generated_keys_have_the_lengths_web_push_checks() {
        let (a, b) = generate_vapid();
        assert!(vapid_valid(&a, &b));
        assert_eq!((a.len(), b.len()), (87, 43));
        assert!(!vapid_valid(&b, &a) && !vapid_valid("", "") && !vapid_valid(&a, "x"));
    }

    #[test]
    fn init_makes_the_secret_and_vapid_once_and_keeps_them() {
        let d = scratch("boot-files");
        let f = init(&d).unwrap();
        assert_eq!(f.secret.len(), 64);
        assert!(f.secret.bytes().all(|c| c.is_ascii_hexdigit()));
        assert!(vapid_valid(&f.vapid_public, &f.vapid_private));
        let again = init(&d).unwrap();
        assert_eq!((again.secret, again.vapid_public), (f.secret, f.vapid_public));
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn an_empty_secret_or_unusable_vapid_refuses_and_nothing_is_replaced() {
        let d = scratch("boot-bad");
        std::fs::write(d.join("secret"), " \n").unwrap();
        assert!(init(&d).unwrap_err().contains("is empty"));
        assert_eq!(std::fs::read(d.join("secret")).unwrap(), b" \n");
        std::fs::write(d.join("secret"), "s").unwrap();
        std::fs::write(d.join("vapid.json"), "not json").unwrap();
        assert!(init(&d).unwrap_err().contains("vapid.json"));
        assert_eq!(std::fs::read(d.join("vapid.json")).unwrap(), b"not json");
        let (a, b) = generate_vapid();
        std::fs::write(d.join("vapid.json"), format!(r#"{{"publicKey":"{a}=","privateKey":"{b}"}}"#)).unwrap();
        assert!(init(&d).is_err(), "padding is not what web-push writes");
        std::fs::remove_dir_all(d).unwrap();
    }
}
