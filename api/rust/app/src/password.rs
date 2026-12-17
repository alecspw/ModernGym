//! password.js: scrypt hashing with two slots and a short queue, the policy, names and e-mail
//! addresses as sign-in names, reset codes. The routes are `routes/password.rs`.
//!
//! A hash is one PHC-style string, `$scrypt$v=1$ln=15,r=8,p=1$<salt b64>$<key b64>`; the parameters
//! travel with it and a hash made with others is replaced after the next good sign-in.
use std::sync::LazyLock;
use std::sync::atomic::{AtomicUsize, Ordering};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use unicode_normalization::UnicodeNormalization;

use crate::password_letters::is_letter;
use crate::session::js_trim;

pub const MIN_LENGTH: usize = 10;
pub const MAX_LENGTH: usize = 256;
pub const EMAIL_MAX: usize = 254;
pub const RESET_TTL_MS: f64 = 24.0 * 3_600_000.0;

const PARAMS: (u8, u32, u32) = (15, 8, 1);
const KEYLEN: usize = 32;
const SALT_BYTES: usize = 16;
/// Node's scrypt runs on the libuv pool, which also serves fs and dns; two slots leave the rest
/// of the server room to breathe. Here they cap the scrypt threads (32 MiB each) the same way.
const SLOTS: usize = 2;
const QUEUE: usize = 32;

struct Slots {
    sem: tokio::sync::Semaphore,
    waiting: AtomicUsize,
}
static SLOT: LazyLock<Slots> = LazyLock::new(|| Slots { sem: tokio::sync::Semaphore::new(SLOTS), waiting: AtomicUsize::new(0) });

/// password.js `BusyError`: every slot and the queue behind them are taken.
#[derive(Debug, PartialEq)]
pub struct Busy;

// ---------------------------------------------------------------------------------- scrypt

struct Phc {
    ln: u8,
    r: u32,
    p: u32,
    salt: Vec<u8>,
    key: Vec<u8>,
}

/// Node's `Buffer.from(s, 'base64')` for a string the regex already limited to `[A-Za-z0-9+/]+=*`:
/// padding is optional, trailing bits are dropped, a lone last character is ignored.
fn b64_lenient(s: &str) -> Vec<u8> {
    use base64::engine::{DecodePaddingMode, GeneralPurpose, GeneralPurposeConfig};
    let t = s.trim_end_matches('=');
    let t = if t.len() % 4 == 1 { &t[..t.len() - 1] } else { t };
    let e = GeneralPurpose::new(&base64::alphabet::STANDARD, GeneralPurposeConfig::new().with_decode_allow_trailing_bits(true).with_decode_padding_mode(DecodePaddingMode::Indifferent));
    e.decode(t).unwrap_or_default()
}

/// password.js `parse()`: the same regex and the same bounds on what a stored string may ask for.
fn parse_phc(s: &str) -> Option<Phc> {
    let rest = s.strip_prefix("$scrypt$v=1$ln=")?;
    let (params, rest) = rest.split_once('$')?;
    let (salt, key) = rest.split_once('$')?;
    let mut ps = params.split(',');
    let num = |x: Option<&str>, pre: &str| -> Option<u32> {
        let d = x?.strip_prefix(pre)?;
        (!d.is_empty() && d.len() <= 2 && d.bytes().all(|c| c.is_ascii_digit())).then(|| d.parse().unwrap())
    };
    let (ln, r, p) = (num(ps.next(), "")?, num(ps.next(), "r=")?, num(ps.next(), "p=")?);
    if ps.next().is_some() {
        return None;
    }
    let b64ok = |x: &str| {
        let t = x.trim_end_matches('=');
        !t.is_empty() && t.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'+' || c == b'/')
    };
    if !b64ok(salt) || !b64ok(key) {
        return None;
    }
    // so a hand-edited db.json cannot make one sign-in allocate more than 256 MiB or spin for minutes
    if !(10..=17).contains(&ln) || !(1..=16).contains(&r) || !(1..=16).contains(&p) || 128u64 * (1 << ln) * r as u64 > 256 * 1024 * 1024 {
        return None;
    }
    // what scrypt itself refuses (log N must stay under 16 r): Node throws there, here it is no hash at all
    if scrypt::Params::new(ln as u8, r, p, 32).is_err() {
        return None;
    }
    let (salt, key) = (b64_lenient(salt), b64_lenient(key));
    if salt.len() < 8 || key.len() < 16 || key.len() > 128 {
        return None;
    }
    Some(Phc { ln: ln as u8, r, p, salt, key })
}

fn scrypt_raw(secret: &str, salt: &[u8], (ln, r, p): (u8, u32, u32), len: usize) -> Vec<u8> {
    let mut out = vec![0; len];
    // Params::new refuses a length over 64 (password.js stores up to 128); the output slice sets the real length.
    let params = scrypt::Params::new(ln, r, p, 32).expect("parse_phc bounded the parameters");
    scrypt::scrypt(secret.as_bytes(), salt, &params, &mut out).expect("a non-empty output");
    out
}

/// One place in the queue behind the slots, given back on drop.
struct Waiting;
impl Drop for Waiting {
    fn drop(&mut self) {
        SLOT.waiting.fetch_sub(1, Ordering::SeqCst);
    }
}

/// password.js `scrypt()`: at most `SLOTS` run at once and `QUEUE` wait behind them; past that, `Busy`.
async fn scrypt(secret: String, salt: Vec<u8>, params: (u8, u32, u32), len: usize) -> Result<Vec<u8>, Busy> {
    let permit = match SLOT.sem.try_acquire() {
        Ok(p) => p,
        Err(_) => {
            // the queue holds QUEUE waiters; one more is turned away
            let mut n = SLOT.waiting.load(Ordering::SeqCst);
            loop {
                if n >= QUEUE {
                    return Err(Busy);
                }
                match SLOT.waiting.compare_exchange(n, n + 1, Ordering::SeqCst, Ordering::SeqCst) {
                    Ok(_) => break,
                    Err(now) => n = now,
                }
            }
            // leaves the queue when the slot comes, and also when this future is dropped while waiting
            let _in_queue = Waiting;
            SLOT.sem.acquire().await.expect("the semaphore is never closed")
        }
    };
    // the slot stays taken while the thread runs, even if this future is dropped: the permit moves in
    Ok(tokio::task::spawn_blocking(move || {
        let _slot = permit;
        scrypt_raw(&secret, &salt, params, len)
    })
    .await
    .expect("scrypt panicked"))
}

fn random(n: usize) -> Vec<u8> {
    let mut b = vec![0u8; n];
    getrandom::fill(&mut b).expect("the OS random source");
    b
}

fn format_hash(salt: &[u8], key: &[u8]) -> String {
    format!("$scrypt$v=1$ln={},r={},p={}${}${}", PARAMS.0, PARAMS.1, PARAMS.2, STANDARD.encode(salt), STANDARD.encode(key))
}

/// NFKC, so the same passphrase typed on two keyboards is one passphrase. Nothing else is changed.
fn normalize(pw: &str) -> String {
    pw.nfkc().collect()
}

pub fn password_length(pw: &str) -> usize {
    normalize(pw).chars().count()
}

pub async fn hash_password(pw: &str) -> Result<String, Busy> {
    let salt = random(SALT_BYTES);
    let key = scrypt(normalize(pw), salt.clone(), PARAMS, KEYLEN).await?;
    Ok(format_hash(&salt, &key))
}

/// A well-formed hash of a random secret nobody knows. Signing in as a name that has no password
/// runs the same scrypt against this, so the answer takes as long either way. Made once, outside
/// the slots, so a full queue cannot leave it failed for good.
static DUMMY: tokio::sync::OnceCell<String> = tokio::sync::OnceCell::const_new();
async fn dummy_hash() -> &'static str {
    DUMMY
        .get_or_init(|| async {
            let (salt, secret) = (random(SALT_BYTES), STANDARD.encode(random(24)));
            let s = salt.clone();
            let key = tokio::task::spawn_blocking(move || scrypt_raw(&secret, &s, PARAMS, KEYLEN)).await.expect("scrypt panicked");
            format_hash(&salt, &key)
        })
        .await
}

/// True only when `pw` matches `stored`. A missing or malformed `stored` does the same work
/// against the dummy hash and answers false.
pub async fn verify_password(pw: &str, stored: Option<&str>) -> Result<bool, Busy> {
    let real = stored.and_then(parse_phc);
    let h = match real {
        Some(h) => h,
        None => parse_phc(dummy_hash().await).expect("the dummy hash parses"),
    };
    let was_real = stored.and_then(parse_phc).is_some();
    // derived at the length the stored key has, so a hash made with another key length still verifies
    let key = scrypt(normalize(pw), h.salt.clone(), (h.ln, h.r, h.p), h.key.len()).await?;
    Ok(was_real && bool::from(key.ct_eq(&h.key)))
}

/// Makes the dummy hash now, so the first sign-in with an unknown name is not the one that pays for it.
pub async fn warm_up() {
    dummy_hash().await;
}

pub fn needs_rehash(stored: Option<&str>) -> bool {
    match stored.and_then(parse_phc) {
        None => true,
        Some(h) => (h.ln, h.r, h.p) != PARAMS,
    }
}

// ---------------------------------------------------------------------------------- names

/// `!!(u && u.pw && typeof u.pw.h === 'string')`
pub fn has_password(u: &serde_json::Value) -> bool {
    u.get("pw").and_then(|p| p.get("h")).is_some_and(serde_json::Value::is_string)
}

/// How names compare for password sign-in: NFKC, trimmed, case-folded. The stored name is never changed.
pub fn name_key(name: &str) -> String {
    js_trim(&normalize(name)).to_lowercase()
}

/// The stored form of an address, or `None` when it is not one. The syntax check is loose on purpose
/// (nothing is ever sent to it): `local@domain`, a dotted domain, no spaces or brackets.
pub fn normalize_email(raw: &str) -> Option<String> {
    let e = name_key(raw);
    if e.is_empty() || e.chars().count() > EMAIL_MAX || e.contains("..") {
        return None;
    }
    // [^\s@<>()[\]\\,;:"], with \s as JS has it
    let bad = |c: char| js_trim(&c.to_string()).is_empty() || matches!(c, '@' | '<' | '>' | '(' | ')' | '[' | ']' | '\\' | ',' | ';' | ':' | '"');
    let (local, domain) = e.split_once('@')?;
    let n = local.chars().count();
    if !(1..=64).contains(&n) || local.chars().any(bad) {
        return None;
    }
    // the domain: one char that is not . _ -, then anything allowed, then the last dot and 2+ chars without a dot
    let d: Vec<char> = domain.chars().collect();
    if d.is_empty() || d.len() > 253 || d.iter().any(|&c| bad(c)) || matches!(d[0], '.' | '_' | '-') {
        return None;
    }
    let dot = d.iter().rposition(|&c| c == '.')?;
    (dot >= 1 && d.len() - dot > 2).then_some(e)
}

/// What the audit log and the console may say about an address: its first character and its
/// domain's. shortcut: a first character outside the BMP is kept whole where JS keeps half of it.
pub fn mask_email(e: &str) -> String {
    let mut it = e.split('@');
    let (local, domain) = (it.next().unwrap_or(""), it.next().unwrap_or(""));
    format!("{}…@{}…", local.chars().next().unwrap_or('?'), domain.chars().next().unwrap_or('?'))
}

// ---------------------------------------------------------------------------------- policy

const COMMON: &[&str] = &[
    "1234567890", "0987654321", "12345678910", "123456789012", "1234567890123", "11111111111",
    "1111111111", "0000000000", "9999999999", "1q2w3e4r5t", "1q2w3e4r5t6y", "q1w2e3r4t5",
    "qwertyuiop", "qwertyuiop[]", "asdfghjkl;", "asdfghjkl", "zxcvbnm,./", "1qaz2wsx3edc",
    "qazwsxedc123", "qwerty123456", "qwertz123456", "azerty123456", "password12", "password123",
    "password1234", "password12345", "passw0rd123", "iloveyou123", "abcdefghij", "abcd123456",
    "abc1234567", "a1b2c3d4e5", "aaaaaaaaaa", "princess123", "football123", "baseball123",
    "sunshine123", "superman123", "welcome123", "welcome1234", "letmein123", "trustno1234",
    "changeme123", "administrator", "opengym123", "opengym1234", "qwerty1234567", "123qweasdzxc",
    "zaq12wsxcde3", "1q2w3e4r5t6y7u", "q1w2e3r4t5y6", "123123123123", "1234512345",
    "123456123456", "monkey12345", "dragon12345", "master12345", "shadow12345", "michael123",
    "jennifer123", "computer123", "starwars123", "whatever123", "freedom1234", "pokemon1234",
    "liverpool123", "chelsea1234", "arsenal1234", "barcelona123", "realmadrid123", "juventus123",
    "hallo12345", "passwort123", "passwort1234", "motdepasse123", "contrasena123", "contraseña123",
    "senha123456", "parola12345", "haslo123456", "wachtwoord123", "salasana123", "gymgymgym1",
];
const STEMS: &[&str] = &[
    "password", "passwort", "passw0rd", "motdepasse", "contrasena", "contraseña", "senha", "parola",
    "haslo", "wachtwoord", "salasana", "qwerty", "qwertz", "azerty", "qwertyuiop", "asdfgh",
    "letmein", "welcome", "iloveyou", "admin", "administrator", "changeme", "opengym", "gym",
    "workout", "fitness", "dragon", "monkey", "football", "baseball", "sunshine", "princess",
    "superman", "batman", "master", "shadow", "trustno", "abc", "abcdef", "secret", "login",
];

/// Why a password may not be used, as a short code the client translates; `None` when it may. `name`
/// is the profile name it will sign in with: that name plus a few digits is not a password.
pub fn password_problem(pw: Option<&str>, name: &str) -> Option<&'static str> {
    let Some(pw) = pw else { return Some("too-short") };
    let len = password_length(pw);
    if len < MIN_LENGTH {
        return Some("too-short");
    }
    if len > MAX_LENGTH {
        return Some("too-long");
    }
    let low = normalize(pw).to_lowercase();
    let distinct: std::collections::HashSet<char> = low.chars().collect();
    if distinct.len() <= 2 || COMMON.contains(&low.as_str()) {
        return Some("too-common");
    }
    // Letters of any script count as the stem; what a length rule gets padded with does not.
    let stem = low.trim_matches(|c: char| !is_letter(c));
    if STEMS.contains(&stem) {
        return Some("too-common");
    }
    let n = name_key(name);
    (n.chars().count() >= 3 && stem == n).then_some("too-common")
}

// ---------------------------------------------------------------------------------- reset codes

const ALPHABET: &[u8; 32] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/// What an admin hands someone who can no longer get in: 12 characters, `XXXX-XXXX-XXXX`.
pub fn make_reset_code() -> String {
    let raw: String = random(12).iter().map(|b| ALPHABET[(b % 32) as usize] as char).collect();
    format!("{}-{}-{}", &raw[..4], &raw[4..8], &raw[8..])
}

fn clean_code(code: &str) -> String {
    code.to_uppercase().chars().filter(|c| c.is_ascii_uppercase() || c.is_ascii_digit()).collect()
}

pub fn hash_reset_code(code: &str) -> String {
    Sha256::digest(format!("opengym-reset:{}", clean_code(code))).iter().map(|b| format!("{b:02x}")).collect()
}

/// `Buffer.from(hex, 'hex')`: stops at the first pair that is not hex.
fn hex_lenient(s: &str) -> Vec<u8> {
    let mut out = Vec::new();
    for p in s.as_bytes().chunks(2) {
        let d = |c: u8| (c as char).to_digit(16);
        match (p.first().and_then(|&c| d(c)), p.get(1).and_then(|&c| d(c))) {
            (Some(a), Some(b)) => out.push((a * 16 + b) as u8),
            _ => break,
        }
    }
    out
}

/// `resetCodeMatches(code, stored)`: `stored` is `{h, exp, by}`; `exp` must still be in the future.
pub fn reset_code_matches(code: &str, stored: &serde_json::Value, now: f64) -> bool {
    let (Some(h), exp) = (stored.get("h").and_then(|v| v.as_str()), stored.get("exp")) else { return false };
    let exp = match exp {
        Some(serde_json::Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(serde_json::Value::String(s)) => crate::session_mint::js_number(s),
        _ => f64::NAN,
    };
    // NaN is not in the future either
    if exp.is_nan() || exp <= now {
        return false;
    }
    let (a, b) = (hex_lenient(&hash_reset_code(code)), hex_lenient(h));
    a.len() == b.len() && bool::from(a.ct_eq(&b))
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod tests {
    use super::*;
    use serde_json::json;

    /// The slots are one per process: the tests that use them take turns, or the queue test would see theirs.
    static TURN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

    #[test]
    fn email_syntax_is_the_node_regex() {
        for ok in ["a@b.co", "Ana.Silva@Example.COM", "x+y@sub.example.org", "a@b.c.de", "é@ü.de", "a@1.23", "a@b.co-", "a@b-.co", "a@b.-co", "a@b._o", "a@b.c_", "a@b.c-", "a@b.éé", "a@b.中文", "a@x.😀😀", "a@😀.com", "😀@b.co", "a@b.cc\u{301}"] {
            assert!(normalize_email(ok).is_some(), "{ok}");
        }
        assert_eq!(normalize_email("  Ana@Example.COM "), Some("ana@example.com".into()));
        for bad in ["", "a", "@b.co", "a@", "a@b", "a@b.c", "a@.b.co", "a@_b.co", "a@-b.co", "a b@c.de", "a@b c.de", "a@@b.co", "a@b@c.de", "a<@b.co", "a@b.co.", "a@b..co", "a..b@c.de", "a@b.c o", "(a)@b.co", "a@b.co,x", "a@b.c.", "a@[b].co", "a\"@b.co", "a@b.c\u{301}"] {
            assert!(normalize_email(bad).is_none(), "{bad}");
        }
        assert!(normalize_email(&format!("{}@b.co", "a".repeat(65))).is_none());
        assert!(normalize_email(&format!("{}@b.co", "a".repeat(64))).is_some());
        assert!(normalize_email(&format!("a@{}.co", "b".repeat(250))).is_none());
        // 254 characters is the most, and only the whole address is counted
        let long = format!("{}@{}.co", "a".repeat(64), "b".repeat(186));
        assert_eq!(long.chars().count(), 254);
        assert!(normalize_email(&long).is_some() && normalize_email(&format!("a{long}")).is_none());
        assert_eq!(mask_email("ana@example.com"), "a…@e…");
        assert_eq!(mask_email(""), "?…@?…");
    }

    #[test]
    fn names_fold_like_node() {
        assert_eq!(name_key("  ＡＮＡ "), "ana");
        assert_eq!(name_key("Cafe\u{301}"), "café");
    }

    #[test]
    fn policy_matches_password_js() {
        let p = |pw: &str| password_problem(Some(pw), "Ana");
        assert_eq!(password_problem(None, "x"), Some("too-short"));
        assert_eq!(p("short"), Some("too-short"));
        assert_eq!(p(&"x".repeat(257)), Some("too-long"));
        assert_eq!(p(&"ab".repeat(20)), Some("too-common"), "two distinct characters");
        assert_eq!(p("1234567890"), Some("too-common"));
        assert_eq!(p("Password123!"), Some("too-common"));
        assert_eq!(p("qwerty.2024"), Some("too-common"));
        // every right-hand side below was computed by running password.js passwordProblem
        assert_eq!(p("ana.2024.2024"), Some("too-common"), "the profile's own name is a stem");
        assert_eq!(p("passwörd123"), None);
        assert_eq!(p("PASSWORD\u{200b}123x"), None);
        assert_eq!(p("ΣΑΣ-ΣΑΣ-ΣΑΣ-x"), None);
        assert_eq!(p("abcdefghij"), Some("too-common"));
        assert_eq!(name_key("ΟΔΥΣΣΕΥΣ"), "οδυσσευς", "final sigma");
        assert_eq!(p("correct horse battery"), None);
        // ten characters, counted by NFKC code points: ten fullwidth digits are ten
        assert_eq!(p("１２３４５６７８９０"), Some("too-common"));
        assert_eq!(p("Ⅷ-the-pass-word"), None);
    }

    #[test]
    fn the_name_plus_digits_is_not_a_password() {
        assert_eq!(password_problem(Some("Alexandra.2024!"), "alexandra"), Some("too-common"));
        assert_eq!(password_problem(Some("Alexandra.2024!"), "ab"), None);
        assert_eq!(password_problem(Some("Alexandra.2024!"), "Bob"), None);
    }

    #[test]
    fn reset_codes_hash_and_match_like_node() {
        let c = make_reset_code();
        assert!(c.len() == 14 && c.as_bytes()[4] == b'-' && c.as_bytes()[9] == b'-');
        assert!(c.bytes().all(|b| b == b'-' || ALPHABET.contains(&b)));
        // opengym-reset: + the cleaned code, sha-256 hex (the value was made by password.js hashResetCode)
        assert_eq!(hash_reset_code("abcd-efgh-jklm"), "037a68c3fc59119ec29a8ac1f61b0d37b8748612d543371395e72d2ca51cefed");
        assert_eq!(hash_reset_code("ABCD EFGH JKLM"), hash_reset_code("abcd-efgh-jklm"));
        let h = hash_reset_code(&c);
        let stored = json!({"h": h, "exp": 5000.0, "by": "x"});
        assert!(reset_code_matches(&c.to_lowercase(), &stored, 1000.0));
        assert!(reset_code_matches(&c.replace('-', " "), &stored, 1000.0));
        assert!(!reset_code_matches(&c, &stored, 5000.0), "expired");
        assert!(!reset_code_matches("AAAA-AAAA-AAAA", &stored, 1000.0));
        assert!(!reset_code_matches(&c, &json!({"h": 5, "exp": 5000}), 1000.0));
        assert!(!reset_code_matches(&c, &json!(null), 1000.0));
        // Buffer.from(…, 'hex') stops at the first bad pair: a stored "ab" + junk is just "ab"
        assert_eq!(hex_lenient("abzz12"), vec![0xab]);
        assert_eq!(hex_lenient("abc"), vec![0xab]);
    }

    #[tokio::test]
    async fn hashes_verify_and_old_parameters_are_replaced() {
        let _turn = TURN.lock().await;
        let h = hash_password("correct horse battery").await.unwrap();
        assert!(h.starts_with("$scrypt$v=1$ln=15,r=8,p=1$"));
        assert!(!needs_rehash(Some(&h)));
        assert!(verify_password("correct horse battery", Some(&h)).await.unwrap());
        // NFKC: a fullwidth spelling is the same passphrase
        assert!(verify_password("ｃorrect horse battery", Some(&h)).await.unwrap());
        assert!(!verify_password("correct horse batterY", Some(&h)).await.unwrap());
        // missing or malformed: the dummy hash, and false
        assert!(!verify_password("x", None).await.unwrap());
        assert!(!verify_password("x", Some("nope")).await.unwrap());
        assert!(needs_rehash(None) && needs_rehash(Some("nope")));
        assert!(needs_rehash(Some(&h.replace("ln=15", "ln=14"))));
    }

    /// The hash is the one password.js stores: a value made by Node's own `hashPassword` verifies.
    #[tokio::test]
    async fn a_hash_node_made_verifies() {
        let _turn = TURN.lock().await;
        // made by password.js hashPassword('Node made this one')
        let h = "$scrypt$v=1$ln=15,r=8,p=1$yaM5SIfJpt0Yp/nZd9fRrA==$GYtTU16mGmlzf89QgNlhbR2Vb7f/wE9NAFjdjOsO0ps=";
        assert!(verify_password("Node made this one", Some(h)).await.unwrap());
        assert!(!verify_password("Node made this one!", Some(h)).await.unwrap());
    }

    #[test]
    fn stored_parameters_are_bounded() {
        let ok = "$scrypt$v=1$ln=15,r=8,p=1$AAECAwQFBgcICQoLDA0ODw==$AAECAwQFBgcICQoLDA0ODw==";
        assert!(parse_phc(ok).is_some());
        for bad in [("ln=15", "ln=9"), ("ln=15", "ln=18"), ("r=8", "r=0"), ("r=8", "r=17"), ("p=1", "p=17"), ("ln=15", "ln=015"), ("v=1", "v=2")] {
            assert!(parse_phc(&ok.replace(bad.0, bad.1)).is_none(), "{bad:?}");
        }
        assert!(parse_phc("$scrypt$v=1$ln=15,r=8,p=1$AAEC$AAECAwQFBgcICQoLDA0ODw==").is_none(), "a salt under 8 bytes");
        assert!(parse_phc("$scrypt$v=1$ln=15,r=8,p=1$AAECAwQFBgcICQoLDA0ODw==$AAEC").is_none(), "a key under 16 bytes");
        assert!(parse_phc(&format!("{ok}$x")).is_none());
        assert!(parse_phc("$scrypt$v=1$ln=17,r=16,p=1$AAECAwQFBgcICQoLDA0ODw==$AAECAwQFBgcICQoLDA0ODw==").is_some());
        assert_eq!(b64_lenient("AAECAw"), vec![0, 1, 2, 3]);
        assert_eq!(b64_lenient("AAECAw=="), vec![0, 1, 2, 3]);
    }

    #[test]
    fn a_hash_scrypt_would_refuse_is_no_hash() {
        // ln 17 with r 1 is under the 256 MiB bound but past 16 r
        assert!(parse_phc("$scrypt$v=1$ln=17,r=1,p=1$AAECAwQFBgcICQoLDA0ODw==$AAECAwQFBgcICQoLDA0ODw==").is_none());
        assert!(parse_phc("$scrypt$v=1$ln=16,r=1,p=1$AAECAwQFBgcICQoLDA0ODw==$AAECAwQFBgcICQoLDA0ODw==").is_none());
        assert!(parse_phc("$scrypt$v=1$ln=15,r=1,p=1$AAECAwQFBgcICQoLDA0ODw==$AAECAwQFBgcICQoLDA0ODw==").is_some());
    }

    /// A dropped hash gives its queue place back, and a dropped one that is already hashing keeps its slot until the thread ends.
    #[tokio::test]
    async fn a_dropped_hash_frees_its_place_and_holds_its_slot_until_scrypt_ends() {
        let _turn = TURN.lock().await;
        let idle = (SLOT.sem.available_permits(), SLOT.waiting.load(Ordering::SeqCst));
        assert_eq!(idle, (SLOTS, 0));
        let tasks: Vec<_> = (0..SLOTS + 3).map(|_| tokio::spawn(hash_password("a perfectly fine passphrase"))).collect();
        tokio::time::sleep(std::time::Duration::from_millis(40)).await;
        assert_eq!(SLOT.waiting.load(Ordering::SeqCst), 3);
        // abort one that is queued (the last) and one that is running (the first)
        tasks[SLOTS + 2].abort();
        tasks[0].abort();
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        assert_eq!(SLOT.waiting.load(Ordering::SeqCst), 2, "the queued one left the queue");
        assert_eq!(SLOT.sem.available_permits(), 0, "the aborted running one still holds its slot while scrypt runs");
        for t in tasks {
            let _ = t.await;
        }
        for _ in 0..200 {
            if SLOT.sem.available_permits() == SLOTS {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        assert_eq!((SLOT.sem.available_permits(), SLOT.waiting.load(Ordering::SeqCst)), idle);
    }

    #[tokio::test]
    async fn past_the_queue_the_answer_is_busy() {
        let _turn = TURN.lock().await;
        let hold: Vec<_> = (0..SLOTS + QUEUE).map(|_| tokio::spawn(hash_password("a perfectly fine passphrase"))).collect();
        // let them all reach the semaphore, then one more has nowhere to wait
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        assert_eq!(hash_password("one too many").await, Err(Busy));
        for h in hold {
            assert!(h.await.unwrap().is_ok());
        }
        assert!(hash_password("and it recovers").await.is_ok());
    }
}
