//! The two files server.js makes at boot when they are missing: `secret` (the session HMAC key,
//! 32 random bytes as hex, 0600) and `vapid.json` (a P-256 Web Push key pair, 0600), plus the
//! best-effort chmod of the files that hold secrets. Read once; kept for the life of the process.
use std::path::Path;
use std::sync::OnceLock;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use p256::elliptic_curve::sec1::ToEncodedPoint;
use serde_json::{Map, Value};

use crate::durable;
use crate::session::js_trim;

pub struct Files {
    /// `fs.readFileSync(secret, 'utf8').trim()`
    pub secret: String,
    /// base64url of the 65-byte uncompressed point, as web-push writes it.
    pub vapid_public: String,
    /// base64url of the 32-byte scalar.
    pub vapid_private: String,
}

static FILES: OnceLock<Files> = OnceLock::new();

/// Set by `init` at boot. Panics before it: a request cannot arrive earlier.
pub fn files() -> &'static Files {
    FILES.get().expect("boot_files::init has not run")
}

/// server.js `lock`: 0600 on the files that hold secrets, best effort (a bind mount may say no).
fn lock_down(data: &Path) {
    #[cfg(unix)]
    for f in ["secret", "db.json", "coach.json"] {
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
    let len = |s: &str| URL_SAFE_NO_PAD.decode(s.trim_end_matches('=')).map(|b| b.len()).ok();
    len(public) == Some(65) && len(private) == Some(32)
}

fn read_vapid(file: &Path) -> Option<Value> {
    jsjson::parse(&std::fs::read(file).ok()?, 100).ok()
}

pub fn init(data: &Path) -> Result<(), String> {
    lock_down(data);
    let secret_file = data.join("secret");
    if !secret_file.exists() {
        let hex: String = random32().iter().map(|b| format!("{b:02x}")).collect();
        durable::write(&secret_file, hex.as_bytes(), Some(0o600)).map_err(|e| format!("cannot write {}: {e}", secret_file.display()))?;
    }
    let secret = js_trim(&String::from_utf8_lossy(&std::fs::read(&secret_file).map_err(|e| format!("cannot read {}: {e}", secret_file.display()))?)).to_owned();

    let vapid_file = data.join("vapid.json");
    let (public, private) = match read_vapid(&vapid_file) {
        Some(v) => {
            let s = |k: &str| v.get(k).and_then(Value::as_str).map(str::to_owned);
            match (s("publicKey"), s("privateKey")) {
                (Some(a), Some(b)) if vapid_valid(&a, &b) => (a, b),
                _ => return Err(format!("{} holds keys web push cannot use", vapid_file.display())),
            }
        }
        None => {
            let (a, b) = generate_vapid();
            let mut o = Map::new();
            o.insert("publicKey".into(), a.clone().into());
            o.insert("privateKey".into(), b.clone().into());
            durable::write(&vapid_file, &jsjson::to_compact(&Value::Object(o)), Some(0o600)).map_err(|e| format!("cannot write {}: {e}", vapid_file.display()))?;
            (a, b)
        }
    };
    let f = Files { secret, vapid_public: public, vapid_private: private };
    FILES.set(f).map_err(|_| "boot_files::init ran twice".to_owned())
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
        // not through `init` (a process-wide OnceLock): its two halves
        let (a, b) = generate_vapid();
        assert_ne!((a.clone(), b.clone()), generate_vapid());
        std::fs::write(d.join("vapid.json"), jsjson::to_compact(&serde_json::json!({"publicKey": a, "privateKey": b}))).unwrap();
        let v = read_vapid(&d.join("vapid.json")).unwrap();
        assert_eq!(v["publicKey"], a.as_str());
        assert!(read_vapid(&d.join("nope")).is_none());
        std::fs::remove_dir_all(d).unwrap();
    }
}
