//! Web Push without the web-push crate (its `ece` dependency pulls OpenSSL by default):
//! RFC 8291 aes128gcm content encryption and RFC 8292 VAPID, on RustCrypto.
use aes_gcm::aead::{Aead, KeyInit};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use p256::ecdsa::signature::Signer;
use p256::elliptic_curve::sec1::ToEncodedPoint;
use sha2::Sha256;

fn hkdf(salt: &[u8], ikm: &[u8], info: &[u8], len: usize) -> Vec<u8> {
    let mut out = vec![0; len];
    hkdf::Hkdf::<Sha256>::new(Some(salt), ikm).expand(info, &mut out).unwrap();
    out
}

/// The request body for one record (payloads up to 3993 bytes). `as_secret` and `salt` are
/// random per message in production; parameters here so tests can pin them.
pub fn encrypt(ua_public: &[u8], auth: &[u8], plain: &[u8], as_secret: &p256::SecretKey, salt: [u8; 16]) -> Result<Vec<u8>, String> {
    let ua = p256::PublicKey::from_sec1_bytes(ua_public).map_err(|_| "bad p256dh")?;
    let as_pub = as_secret.public_key().to_encoded_point(false);
    let shared = p256::ecdh::diffie_hellman(as_secret.to_nonzero_scalar(), ua.as_affine());
    let key_info = [b"WebPush: info\0".as_slice(), ua_public, as_pub.as_bytes()].concat();
    let ikm = hkdf(auth, shared.raw_secret_bytes(), &key_info, 32);
    let cek = hkdf(&salt, &ikm, b"Content-Encoding: aes128gcm\0", 16);
    let nonce = hkdf(&salt, &ikm, b"Content-Encoding: nonce\0", 12);
    let mut rec = plain.to_vec();
    rec.push(2); // last record, no padding
    if rec.len() + 16 > 4096 - 86 {
        return Err("payload too large for one record".into());
    }
    let ct = aes_gcm::Aes128Gcm::new(cek.as_slice().into()).encrypt(nonce.as_slice().into(), rec.as_slice()).unwrap();
    let mut body = salt.to_vec();
    body.extend(4096u32.to_be_bytes());
    body.push(65);
    body.extend(as_pub.as_bytes());
    body.extend(ct);
    Ok(body)
}

/// The receiving side (a browser's job); here only to check bodies made by Node's web-push.
pub fn decrypt(ua_secret: &p256::SecretKey, auth: &[u8], body: &[u8]) -> Result<Vec<u8>, String> {
    let salt = &body[..16];
    let idlen = body[20] as usize;
    let as_pub = &body[21..21 + idlen];
    let ua_public = ua_secret.public_key().to_encoded_point(false);
    let shared = p256::ecdh::diffie_hellman(ua_secret.to_nonzero_scalar(), p256::PublicKey::from_sec1_bytes(as_pub).map_err(|_| "bad key")?.as_affine());
    let key_info = [b"WebPush: info\0".as_slice(), ua_public.as_bytes(), as_pub].concat();
    let ikm = hkdf(auth, shared.raw_secret_bytes(), &key_info, 32);
    let cek = hkdf(salt, &ikm, b"Content-Encoding: aes128gcm\0", 16);
    let nonce = hkdf(salt, &ikm, b"Content-Encoding: nonce\0", 12);
    let mut pt = aes_gcm::Aes128Gcm::new(cek.as_slice().into()).decrypt(nonce.as_slice().into(), &body[21 + idlen..]).map_err(|_| "tag")?;
    while pt.last() == Some(&0) {
        pt.pop();
    }
    if pt.pop() != Some(2) {
        return Err("no delimiter".into());
    }
    Ok(pt)
}

/// `vapid t=<jwt>, k=<public key>`, as web-push 3.6.7 sends it for aes128gcm. `exp` in seconds.
pub fn vapid_header(endpoint: &str, subject: &str, private_b64u: &str, public_b64u: &str, exp: u64) -> Result<String, String> {
    let d = URL_SAFE_NO_PAD.decode(private_b64u).map_err(|_| "vapid private key")?;
    let sk = p256::ecdsa::SigningKey::from_slice(&d).map_err(|_| "vapid private key")?;
    let aud = origin_of(endpoint).ok_or("endpoint is not a URL")?;
    let h = URL_SAFE_NO_PAD.encode(br#"{"typ":"JWT","alg":"ES256"}"#);
    let c = URL_SAFE_NO_PAD.encode(serde_json::json!({ "aud": aud, "exp": exp, "sub": subject }).to_string());
    let input = format!("{h}.{c}");
    let sig: p256::ecdsa::Signature = sk.sign(input.as_bytes());
    Ok(format!("vapid t={input}.{}, k={public_b64u}", URL_SAFE_NO_PAD.encode(sig.to_bytes())))
}
fn origin_of(u: &str) -> Option<String> {
    let (scheme, rest) = u.split_once("://")?;
    let host = rest.split(['/', '?', '#']).next()?;
    Some(format!("{scheme}://{host}"))
}

/// webpush.generateVAPIDKeys(): base64url of the 65-byte point and the 32-byte scalar.
pub fn generate_vapid(sk: &p256::SecretKey) -> (String, String) {
    (URL_SAFE_NO_PAD.encode(sk.public_key().to_encoded_point(false).as_bytes()), URL_SAFE_NO_PAD.encode(sk.to_bytes()))
}
