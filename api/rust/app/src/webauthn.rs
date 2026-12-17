//! (HANDOFF-rust-plan.md 9a; ported from api/rust/spike/wp03.)
//! What @simplewebauthn/server 13.3.3 verifyRegistrationResponse / verifyAuthenticationResponse
//! do for this server's options (requireUserVerification: false, attestation 'none'), in the same
//! order, with the same error texts (server.js echoes them: verifyError / isMisconfigured).
use crate::cbor::{self, C};
use base64::Engine;
use serde_json::Value;
use sha2::{Digest, Sha256};

/// `process.env.RP_ID || 'localhost'`, read once.
pub fn rp_id() -> String {
    static V: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    V.get_or_init(|| std::env::var("RP_ID").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| "localhost".into())).clone()
}

/// `process.env.RP_NAME || 'ModernGym'`, read once.
pub fn rp_name() -> String {
    static V: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    V.get_or_init(|| std::env::var("RP_NAME").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| "ModernGym".into())).clone()
}

pub struct Expect<'a> {
    pub challenge: &'a str,
    pub origin: &'a str,
    pub rp_id: &'a str,
}

#[derive(Debug, PartialEq)]
pub enum Reg {
    Verified { id: String, public_key: Vec<u8>, counter: u32 },
    NotVerified,
}
#[derive(Debug, PartialEq)]
pub struct Auth {
    pub verified: bool,
    pub new_counter: u32,
}

type R<T> = Result<T, String>;

/// Buffer/@hexagon base64url decoding: both alphabets, padding optional.
pub fn b64u_dec(s: &str) -> Vec<u8> {
    use base64::engine::{general_purpose::GeneralPurpose, DecodePaddingMode, GeneralPurposeConfig};
    const LENIENT: GeneralPurpose = GeneralPurpose::new(&base64::alphabet::URL_SAFE,
        GeneralPurposeConfig::new().with_decode_allow_trailing_bits(true).with_decode_padding_mode(DecodePaddingMode::Indifferent));
    let t: String = s.trim_end_matches('=').chars().map(|c| match c { '+' => '-', '/' => '_', c => c }).collect();
    LENIENT.decode(t).unwrap_or_default()
}
pub fn b64u(b: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b)
}
fn is_b64url(v: &Value) -> R<bool> {
    let s = v.as_str().ok_or("Cannot read properties of non-string (base64url)")?;
    Ok(s.trim_end_matches('=').bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_'))
}
fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::String(s)) => !s.is_empty(),
        Some(Value::Number(n)) => n.as_f64().is_some_and(|f| f != 0.0),
        _ => true,
    }
}
/// `${v}` in a template literal.
fn tpl(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Null) => "null".into(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(n @ Value::Number(_)) => String::from_utf8(jsjson::to_compact(n)).expect("json is utf-8"),
        Some(Value::Array(a)) => a.iter().map(|x| if x.is_null() { String::new() } else { tpl(Some(x)) }).collect::<Vec<_>>().join(","),
        Some(Value::Object(_)) => "[object Object]".into(),
    }
}
/// `Number(v)` for the comparisons above (`undefined` is NaN, so it compares false both ways).
fn js_number(v: Option<&Value>) -> f64 {
    match v {
        None => f64::NAN,
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => crate::session_mint::js_number(s),
        Some(Value::Array(a)) if a.is_empty() => 0.0,
        Some(_) => f64::NAN,
    }
}
fn sha256(b: &[u8]) -> [u8; 32] {
    Sha256::digest(b).into()
}

fn client_data(v: Option<&Value>) -> R<Value> {
    let s = v.and_then(Value::as_str).ok_or("The first argument must be of type string")?;
    jsjson::parse(&b64u_dec(s), usize::MAX).map_err(|_| "Unexpected token in JSON".to_string())
}

fn ids(resp: &Value) -> R<()> {
    if !truthy(resp.get("id")) {
        return Err("Missing credential ID".into());
    }
    if resp.get("id") != resp.get("rawId") {
        return Err("Credential ID was not base64url-encoded".into());
    }
    if resp.get("type").and_then(Value::as_str) != Some("public-key") {
        return Err(format!("Unexpected credential type {}, expected \"public-key\"", tpl(resp.get("type"))));
    }
    Ok(())
}

pub struct AuthData {
    pub rp_id_hash: Vec<u8>,
    pub up: bool,
    pub be: bool,
    pub bs: bool,
    pub counter: u32,
    pub aaguid: Option<Vec<u8>>,
    pub cred_id: Option<Vec<u8>>,
    pub cose: Option<Vec<u8>>, // re-encoded, as stored
}

const BAD_EDDSA: [u8; 17] = [0xa3, 0x01, 0x63, 0x4f, 0x4b, 0x50, 0x03, 0x27, 0x20, 0x67, 0x45, 0x64, 0x32, 0x35, 0x35, 0x31, 0x39];

pub fn parse_auth_data(a: &[u8]) -> R<AuthData> {
    if a.len() < 37 {
        return Err(format!("Authenticator data was {} bytes, expected at least 37 bytes", a.len()));
    }
    let f = a[32];
    let mut p = 37;
    let counter = u32::from_be_bytes(a[33..37].try_into().unwrap());
    let (mut aaguid, mut cred_id, mut cose) = (None, None, None);
    let rd = |p: usize, n: usize| a.get(p..(p + n).min(a.len())).unwrap_or(&[]).to_vec(); // Uint8Array#slice clamps
    if f & 0x40 != 0 {
        aaguid = Some(rd(p, 16));
        p += 16;
        if a.len() < p + 2 {
            return Err("Offset is outside the bounds of the DataView".into());
        }
        let n = u16::from_be_bytes([a[p], a[p + 1]]) as usize;
        p += 2;
        cred_id = Some(rd(p, n));
        p += n;
        let mut rest = a.get(p..).unwrap_or(&[]).to_vec();
        if rest.starts_with(&BAD_EDDSA) {
            rest[0] = 0xa4; // Firefox 117 EdDSA quirk, as simplewebauthn patches it
        }
        let k = cbor::reencode(&cbor::decode_first(&rest)?);
        p += k.len();
        cose = Some(k);
    }
    if f & 0x80 != 0 {
        let e = cbor::reencode(&cbor::decode_first(a.get(p..).unwrap_or(&[]))?);
        p += e.len();
    }
    if a.len() > p {
        return Err("Leftover bytes detected while parsing authenticator data".into());
    }
    Ok(AuthData { rp_id_hash: a[..32].to_vec(), up: f & 1 != 0, be: f & 8 != 0, bs: f & 16 != 0, counter, aaguid, cred_id, cose })
}

fn backup_flags(d: &AuthData) -> R<()> {
    if !d.be && d.bs {
        return Err("Single-device credential indicated that it was backed up, which should be impossible.".into());
    }
    Ok(())
}

const REG_ALGS: [i64; 10] = [-8, -7, -36, -37, -38, -39, -257, -258, -259, -65535];

pub fn verify_registration(resp: &Value, e: &Expect) -> R<Reg> {
    ids(resp)?;
    let r = resp.get("response").ok_or("Cannot read properties of undefined (reading 'clientDataJSON')")?;
    let cd = client_data(r.get("clientDataJSON"))?;
    let ty = cd.get("type");
    if ty.and_then(Value::as_str) != Some("webauthn.create") {
        return Err(format!("Unexpected registration response type: {}", tpl(ty)));
    }
    if cd.get("challenge").and_then(Value::as_str) != Some(e.challenge) {
        return Err(format!("Unexpected registration response challenge \"{}\", expected \"{}\"", tpl(cd.get("challenge")), e.challenge));
    }
    if cd.get("origin").and_then(Value::as_str) != Some(e.origin) {
        return Err(format!("Unexpected registration response origin \"{}\", expected \"{}\"", tpl(cd.get("origin")), e.origin));
    }
    if truthy(cd.get("tokenBinding")) {
        let tb = &cd["tokenBinding"];
        if !(tb.is_object() || tb.is_array()) {
            return Err(format!("Unexpected value for TokenBinding \"{}\"", tpl(Some(tb))));
        }
        if !matches!(tb.get("status").and_then(Value::as_str), Some("present" | "supported" | "not-supported")) {
            return Err(format!("Unexpected tokenBinding.status value of \"{}\"", tpl(tb.get("status"))));
        }
    }
    let ao_b = b64u_dec(r.get("attestationObject").and_then(Value::as_str).unwrap_or(""));
    let ao = cbor::decode_first(&ao_b)?;
    let fmt = ao.get_text("fmt").cloned();
    let auth_data = match ao.get_text("authData") {
        Some(C::Bytes(b)) => b.clone(),
        _ => return Err("Cannot read properties of undefined (reading 'byteLength')".into()),
    };
    let att = ao.get_text("attStmt").cloned();
    let d = parse_auth_data(&auth_data)?;
    if d.rp_id_hash != sha256(e.rp_id.as_bytes()) {
        return Err("Unexpected RP ID hash".into());
    }
    if !d.up {
        return Err("User presence was required, but user was not present".into());
    }
    // requireUserVerification: false. UV is never checked: PIN-less security keys must work.
    let (Some(cred_id), Some(cose), Some(_)) = (&d.cred_id, &d.cose, &d.aaguid) else {
        return Err("No credential ID was provided by authenticator".into());
    };
    let key = cbor::decode_first(cose)?;
    let alg = match key.get_int(3) {
        Some(C::Int(a)) => *a,
        Some(C::Float(f)) => *f as i64,
        _ => return Err("Credential public key was missing numeric alg".into()),
    };
    if !REG_ALGS.contains(&alg) {
        return Err(format!("Unexpected public key alg \"{alg}\", expected one of \"-8, -7, -36, -37, -38, -39, -257, -258, -259, -65535\""));
    }
    let cdh = sha256(&b64u_dec(r["clientDataJSON"].as_str().unwrap()));
    let fmt_s = match &fmt {
        Some(C::Text(t, _)) => t.clone(),
        other => format!("{other:?}"),
    };
    let verified = match fmt_s.as_str() {
        "none" => {
            if matches!(&att, Some(C::Map(m)) if !m.is_empty()) {
                return Err("None attestation had unexpected attestation statement".into());
            }
            true
        }
        "packed" => {
            let att = att.unwrap_or(C::Map(vec![]));
            let Some(C::Bytes(sig)) = att.get_text("sig") else {
                return Err("No attestation signature provided in attestation statement (Packed)".into());
            };
            let a = match att.get_text("alg") {
                Some(C::Int(a)) if *a != 0 => *a,
                None | Some(C::Int(0)) => return Err("Attestation statement did not contain alg (Packed)".into()),
                Some(o) => return Err(format!("Attestation statement contained invalid alg {o:?} (Packed)")),
            };
            if att.get_text("x5c").is_some() {
                // Full attestation. Not checked: see the plan, WebAuthn decision (attestation is never used for trust).
                true
            } else {
                let data = [auth_data.as_slice(), &cdh].concat();
                verify_sig(&key, sig, &data, Some(a))?
            }
        }
        // Not checked, accepted as 'none': browsers send none for attestation 'none'.
        "fido-u2f" | "android-safetynet" | "android-key" | "tpm" | "apple" => true,
        _ => return Err(format!("Unsupported Attestation Format: {fmt_s}")),
    };
    if !verified {
        return Ok(Reg::NotVerified);
    }
    backup_flags(&d)?;
    Ok(Reg::Verified { id: b64u(cred_id), public_key: cose.clone(), counter: d.counter })
}

/// `stored_counter` is the row's `counter` as stored (`None` when the row has none), read the way JS
/// compares it: `(new > 0 || stored > 0) && new <= stored`.
pub fn verify_authentication(resp: &Value, e: &Expect, public_key: &[u8], stored_counter: Option<&Value>) -> R<Auth> {
    ids(resp)?;
    let r = resp.get("response").cloned().unwrap_or(Value::Null);
    if !r.get("clientDataJSON").is_some_and(Value::is_string) {
        return Err("Credential response clientDataJSON was not a string".into());
    }
    let cd = client_data(r.get("clientDataJSON"))?;
    let ty = cd.get("type");
    if ty.and_then(Value::as_str) != Some("webauthn.get") {
        return Err(format!("Unexpected authentication response type: {}", tpl(ty)));
    }
    if cd.get("challenge").and_then(Value::as_str) != Some(e.challenge) {
        return Err(format!("Unexpected authentication response challenge \"{}\", expected \"{}\"", tpl(cd.get("challenge")), e.challenge));
    }
    if cd.get("origin").and_then(Value::as_str) != Some(e.origin) {
        return Err(format!("Unexpected authentication response origin \"{}\", expected \"{}\"", tpl(cd.get("origin")), e.origin));
    }
    if !is_b64url(r.get("authenticatorData").unwrap_or(&Value::Null))? {
        return Err("Credential response authenticatorData was not a base64url string".into());
    }
    if !is_b64url(r.get("signature").unwrap_or(&Value::Null))? {
        return Err("Credential response signature was not a base64url string".into());
    }
    if truthy(r.get("userHandle")) && !r["userHandle"].is_string() {
        return Err("Credential response userHandle was not a string".into());
    }
    // userHandle is NOT compared with the profile: simplewebauthn does not, and neither does server.js.
    if truthy(cd.get("tokenBinding")) {
        let tb = &cd["tokenBinding"];
        if !(tb.is_object() || tb.is_array()) {
            return Err("ClientDataJSON tokenBinding was not an object".into());
        }
        if !matches!(tb.get("status").and_then(Value::as_str), Some("present" | "supported" | "notSupported")) {
            return Err(format!("Unexpected tokenBinding status {}", tpl(tb.get("status"))));
        }
    }
    let ad = b64u_dec(r["authenticatorData"].as_str().unwrap());
    let d = parse_auth_data(&ad)?;
    if d.rp_id_hash != sha256(e.rp_id.as_bytes()) {
        return Err("Unexpected RP ID hash".into());
    }
    if !d.up {
        return Err("User not present during authentication".into());
    }
    let data = [ad.as_slice(), &sha256(&b64u_dec(r["clientDataJSON"].as_str().unwrap()))].concat();
    let sig = b64u_dec(r["signature"].as_str().unwrap());
    let stored = js_number(stored_counter);
    if (d.counter > 0 || stored > 0.0) && f64::from(d.counter) <= stored {
        return Err(format!("Response counter value {} was lower than expected {}", d.counter, tpl(stored_counter)));
    }
    backup_flags(&d)?;
    let key = cbor::decode_first(public_key)?;
    let verified = verify_sig(&key, &sig, &data, None)?;
    Ok(Auth { verified, new_counter: d.counter })
}

fn hash_of(alg: i64) -> R<&'static str> {
    Ok(match alg {
        -65535 => "SHA-1",
        -7 | -37 | -257 => "SHA-256",
        -35 | -38 | -258 => "SHA-384",
        -36 | -39 | -259 | -8 => "SHA-512",
        _ => return Err(format!("Could not map COSE alg value of {alg} to a WebCrypto alg")),
    })
}
fn digest(h: &str, data: &[u8]) -> Vec<u8> {
    match h {
        "SHA-1" => sha1::Sha1::digest(data).to_vec(),
        "SHA-256" => Sha256::digest(data).to_vec(),
        "SHA-384" => sha2::Sha384::digest(data).to_vec(),
        _ => sha2::Sha512::digest(data).to_vec(),
    }
}
const COSE_ALGS: [i64; 13] = [-7, -8, -35, -36, -37, -38, -39, -47, -257, -258, -259, -65535, -65535];
fn bytes(k: &C, label: i64, what: &str) -> R<Vec<u8>> {
    match k.get_int(label) {
        Some(C::Bytes(b)) => Ok(b.clone()),
        _ => Err(format!("Public key was missing {what}")),
    }
}

/// isoCrypto.verify: EC2 (DER signature, any of P-256/384/521, hash from alg), RSA (PKCS#1 v1.5 or
/// PSS with salt = hash length), OKP Ed25519. Ok(false) for a signature that does not verify.
pub fn verify_sig(k: &C, sig: &[u8], data: &[u8], hash_override: Option<i64>) -> R<bool> {
    let kty = k.get_int(1).cloned();
    let alg = match k.get_int(3) {
        Some(C::Int(a)) => Some(*a),
        _ => None,
    };
    match kty {
        Some(C::Int(2)) => {
            let crv = match k.get_int(-1) {
                Some(C::Int(c)) if [1, 2, 3, 6, 8].contains(c) => *c,
                o => return Err(format!("unknown COSE curve {}", o.map(|c| format!("{c:?}")).unwrap_or("undefined".into()))),
            };
            let n = match crv {
                1 => 32,
                2 => 48,
                3 => 66,
                _ => return Err(format!("Unexpected COSE crv value of {crv} (EC2)")),
            };
            let (r, s) = der_rs(sig, n)?;
            let alg = alg.ok_or("Public key was missing alg (EC2)")?;
            let (x, y) = (bytes(k, -2, "x (EC2)")?, bytes(k, -3, "y (EC2)")?);
            let h = digest(hash_of(hash_override.unwrap_or(alg))?, data);
            let mut point = vec![4u8];
            point.extend(&x);
            point.extend(&y);
            use p256::ecdsa::signature::hazmat::PrehashVerifier;
            Ok(match crv {
                1 => p256::ecdsa::VerifyingKey::from_sec1_bytes(&point).ok().zip(p256::ecdsa::Signature::from_scalars(<[u8; 32]>::try_from(r).unwrap(), <[u8; 32]>::try_from(s).unwrap()).ok())
                    .is_some_and(|(vk, sg)| vk.verify_prehash(&h, &sg).is_ok()),
                2 => p384::ecdsa::VerifyingKey::from_sec1_bytes(&point).ok().zip(p384::ecdsa::Signature::from_scalars(<[u8; 48]>::try_from(r).unwrap(), <[u8; 48]>::try_from(s).unwrap()).ok())
                    .is_some_and(|(vk, sg)| vk.verify_prehash(&h, &sg).is_ok()),
                _ => p521::ecdsa::VerifyingKey::from_sec1_bytes(&point).ok().zip(p521::ecdsa::Signature::from_slice(&[r, s].concat()).ok())
                    .is_some_and(|(vk, sg)| vk.verify_prehash(&h, &sg).is_ok()),
            })
        }
        Some(C::Int(3)) => {
            let alg = alg.ok_or("Public key was missing alg (RSA)")?;
            if !COSE_ALGS.contains(&alg) {
                return Err(format!("Public key had invalid alg {alg} (RSA)"));
            }
            let (n, e) = (bytes(k, -1, "n (RSA)")?, bytes(k, -2, "e (RSA)")?);
            let pss = matches!(alg, -39..=-37);
            if !pss && !matches!(alg, -257 | -258 | -259 | -65535) {
                return Err(format!("Unexpected RSA key algorithm {alg}"));
            }
            let h = hash_of(hash_override.unwrap_or(alg))?;
            let Ok(pk) = rsa::RsaPublicKey::new_with_max_size(rsa::BigUint::from_bytes_be(&n), rsa::BigUint::from_bytes_be(&e), 16384) else {
                return Err("RSA key import failed".into());
            };
            let hd = digest(h, data);
            let r = match (pss, h) {
                (false, "SHA-1") => pk.verify(rsa::Pkcs1v15Sign::new::<sha1::Sha1>(), &hd, sig),
                (false, "SHA-256") => pk.verify(rsa::Pkcs1v15Sign::new::<Sha256>(), &hd, sig),
                (false, "SHA-384") => pk.verify(rsa::Pkcs1v15Sign::new::<sha2::Sha384>(), &hd, sig),
                (false, _) => pk.verify(rsa::Pkcs1v15Sign::new::<sha2::Sha512>(), &hd, sig),
                (true, "SHA-256") => pk.verify(rsa::Pss::new_with_salt::<Sha256>(32), &hd, sig),
                (true, "SHA-384") => pk.verify(rsa::Pss::new_with_salt::<sha2::Sha384>(48), &hd, sig),
                (true, _) => pk.verify(rsa::Pss::new_with_salt::<sha2::Sha512>(64), &hd, sig),
            };
            Ok(r.is_ok())
        }
        Some(C::Int(1)) => {
            let alg = alg.ok_or("Public key was missing alg (OKP)")?;
            if !COSE_ALGS.contains(&alg) {
                return Err(format!("Public key had invalid alg {alg} (OKP)"));
            }
            match k.get_int(-1) {
                Some(C::Int(6)) => {}
                None => return Err("Public key was missing crv (OKP)".into()),
                Some(o) => return Err(format!("Unexpected COSE crv value of {o:?} (OKP)")),
            }
            let x = bytes(k, -2, "x (OKP)")?;
            let Ok(vk) = ed25519_dalek::VerifyingKey::from_bytes(&x.try_into().map_err(|_| "bad Ed25519 key")?) else {
                return Err("bad Ed25519 key".into());
            };
            let Ok(sg) = ed25519_dalek::Signature::from_slice(sig) else { return Ok(false) };
            Ok(ed25519_dalek::Verifier::verify(&vk, data, &sg).is_ok())
        }
        o => Err(format!("Signature verification with public key of kty {} is not supported by this method", o.map(|c| format!("{c:?}")).unwrap_or("undefined".into()))),
    }
}

/// unwrapEC2Signature: DER SEQUENCE { r INTEGER, s INTEGER } -> fixed-width r and s.
fn der_rs(sig: &[u8], n: usize) -> R<(Vec<u8>, Vec<u8>)> {
    let bad = || "Unable to parse ECDSA signature".to_string();
    let len = |b: &[u8], p: usize| -> R<(usize, usize)> {
        let l = *b.get(p).ok_or_else(bad)? as usize;
        if l < 0x80 {
            return Ok((l, p + 1));
        }
        let k = l & 0x7f;
        let v = b.get(p + 1..p + 1 + k).ok_or_else(bad)?.iter().fold(0usize, |a, &x| (a << 8) | x as usize);
        Ok((v, p + 1 + k))
    };
    if sig.first() != Some(&0x30) {
        return Err(bad());
    }
    let (_, mut p) = len(sig, 1)?;
    let mut out = vec![];
    for _ in 0..2 {
        if sig.get(p) != Some(&0x02) {
            return Err(bad());
        }
        let (l, q) = len(sig, p + 1)?;
        let v = sig.get(q..q + l).ok_or_else(bad)?;
        p = q + l;
        let norm = if v.len() < n {
            [vec![0; n - v.len()], v.to_vec()].concat()
        } else if v.len() == n {
            v.to_vec()
        } else if v.len() == n + 1 && v[0] == 0 && v[1] & 0x80 != 0 {
            v[1..].to_vec()
        } else {
            return Err(format!("Invalid signature component length {}, expected {}", v.len(), n));
        };
        out.push(norm);
    }
    Ok((out.remove(0), out.remove(0)))
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod tests {
    use super::*;
    use serde_json::json;

    /// The spike's fixtures (HANDOFF-rust-plan.md 9a): what @simplewebauthn/server answers for each
    /// case, made by `node api/rust/spike/node/gen.mjs`. `WEBAUTHN_FIXTURES` names a freshly made file.
    #[test]
    fn same_outcome_and_error_text_as_simplewebauthn() {
        let path = std::env::var("WEBAUTHN_FIXTURES").map(std::path::PathBuf::from).unwrap_or_else(|_| std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../spike/fixtures/webauthn.json"));
        let cases = jsjson::parse(&std::fs::read(&path).unwrap(), 64).unwrap();
        let cases = cases.as_array().unwrap();
        let mut bad = vec![];
        for c in cases {
            let name = c["name"].as_str().unwrap();
            let i = &c["input"];
            let e = Expect { challenge: i["expectedChallenge"].as_str().unwrap_or(""), origin: i["expectedOrigin"].as_str().unwrap_or(""), rp_id: i["expectedRPID"].as_str().unwrap_or("") };
            let got = match c["kind"].as_str().unwrap() {
                "reg" => match verify_registration(&i["response"], &e) {
                    Ok(Reg::Verified { id, public_key, counter }) => json!({"ok": true, "verified": true, "id": id, "publicKey": b64u(&public_key), "counter": counter}),
                    Ok(Reg::NotVerified) => json!({"ok": true, "verified": false}),
                    Err(m) => json!({"ok": false, "error": m}),
                },
                "auth" => {
                    let pk = b64u_dec(i["credential"]["publicKey"].as_str().unwrap());
                    match verify_authentication(&i["response"], &e, &pk, i["credential"].get("counter")) {
                        Ok(a) => json!({"ok": true, "verified": a.verified, "newCounter": a.new_counter}),
                        Err(m) => json!({"ok": false, "error": m}),
                    }
                }
                _ => json!({"publicKey": i["row"]["publicKey"]}), // softPasskey's stored row = what registration stores
            };
            if got != c["node"] {
                bad.push(format!("{name}:\n  rust {got}\n  node {}", c["node"]));
            }
        }
        assert!(cases.len() >= 51, "{} cases", cases.len());
        assert!(bad.is_empty(), "{} of {} differ:\n{}", bad.len(), cases.len(), bad.join("\n"));
    }

    /// JS reads a stored counter loosely: a missing one is NaN (never "lower"), null is 0, a numeric string a number.
    #[test]
    fn the_stored_counter_is_read_the_js_way() {
        assert!(js_number(None).is_nan());
        assert_eq!(js_number(Some(&json!(null))), 0.0);
        assert_eq!(js_number(Some(&json!("5"))), 5.0);
        assert_eq!(js_number(Some(&json!(7))), 7.0);
        assert_eq!(tpl(None), "undefined");
        assert_eq!(tpl(Some(&json!(4294967295u32))), "4294967295");
    }
}
