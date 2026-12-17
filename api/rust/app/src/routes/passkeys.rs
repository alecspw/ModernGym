//! Passkeys (server.js `/api/register/*`, `/api/login/*` and `passkeyRoutes`, with
//! passkeys-store.js): sign up and sign in with a passkey, and Settings → Passkeys (list, add,
//! rename, remove). The device-link routes that also make passkeys are D1's.
//!
//! The ceremony checks are `crate::webauthn` (HANDOFF-rust-plan.md 9a), the challenges
//! `crate::challenges`. As in `password.rs`, where Node checks, awaits and checks again, the second
//! check and the change share one `core` lock; the signature check itself runs outside it.
use axum::response::Response;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::{Map, Value};

use super::password::{Cx, Proof, Rec, done, iso, js_str, log, mint, obj, passkey_count, prove_owner, public_user, read, reply, save, text, uid_of, user_str};
use super::{Ctx, Route};
use crate::body::{self, HttpError};
use crate::challenges::Challenge;
use crate::core::Shared;
use crate::core_session::{self, session_in};
use crate::db::{self, find_user};
use crate::db_mirror::truthy;
use crate::password::has_password;
use crate::rate_limit::{limit_address, now_ms, trust_proxy};
use crate::session::js_trim;
use crate::webauthn::{self, Expect, Reg};

/// passkeys-store.js MAX_PASSKEYS and NAME_MAX.
const MAX_PASSKEYS: usize = 20;
const NAME_MAX: usize = 40;

macro_rules! bail {
    ($cx:expr, $recs:expr, $resp:expr) => {
        return done(&$cx, $recs, $resp).await
    };
}

// ------------------------------------------------------------------------------------ db.creds

/// The rows of `db.creds`.
pub(super) fn creds(db: &Value) -> impl Iterator<Item = &Value> {
    db.get("creds").and_then(Value::as_array).map(|a| a.as_slice()).unwrap_or(&[]).iter()
}

fn creds_mut(db: &mut Value) -> Option<&mut Vec<Value>> {
    if !db.get("creds").is_some_and(Value::is_array) {
        db["creds"] = Value::Array(vec![]);
    }
    db.get_mut("creds")?.as_array_mut()
}

/// After a verified assertion: `cred.counter = newCounter; cred.lastUsed = now` on the row with this id
/// (and owner, for a step-up). A row removed meanwhile is simply not there to change.
pub(super) fn note_use(db: &mut Value, id: &str, owner: Option<&str>, counter: u32, now: f64) {
    let row = db.get_mut("creds").and_then(Value::as_array_mut).and_then(|a| a.iter_mut().find(|r| user_str(r, "id") == Some(id) && owner.is_none_or(|o| user_str(r, "userId") == Some(o))));
    if let Some(r) = row.filter(|r| r.is_object()) {
        r["counter"] = counter.into();
        r["lastUsed"] = iso(now).into();
    }
}

/// `\p{Cf}` as Node 24 reads it (made with `/\p{Cf}/u` over every code point).
const CF: [(u32, u32); 21] = [
    (0xad, 0xad), (0x600, 0x605), (0x61c, 0x61c), (0x6dd, 0x6dd), (0x70f, 0x70f), (0x890, 0x891), (0x8e2, 0x8e2), (0x180e, 0x180e), (0x200b, 0x200f),
    (0x202a, 0x202e), (0x2060, 0x2064), (0x2066, 0x206f), (0xfeff, 0xfeff), (0xfff9, 0xfffb), (0x110bd, 0x110bd), (0x110cd, 0x110cd), (0x13430, 0x1343f),
    (0x1bca0, 0x1bca3), (0x1d173, 0x1d17a), (0xe0001, 0xe0001), (0xe0020, 0xe007f),
];

/// JS `\s`.
fn js_space(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}

/// passkeys-store.js `passkeyName`: control characters out, invisible format characters out (the
/// two joiners stay), runs of whitespace folded, trimmed, cut at 40 UTF-16 units.
fn passkey_name(v: Option<&Value>) -> String {
    let s = v.and_then(Value::as_str).unwrap_or("");
    let mut out = String::new();
    for c in s.chars() {
        let c = if (c as u32) < 0x20 || c == '\u{7f}' { ' ' } else { c };
        if c != '\u{200c}' && c != '\u{200d}' && CF.iter().any(|(a, b)| (*a..=*b).contains(&(c as u32))) {
            continue;
        }
        if js_space(c) {
            if !out.ends_with(' ') {
                out.push(' ');
            }
        } else {
            out.push(c);
        }
    }
    jsjson::js_slice(js_trim(&out), 0, NAME_MAX)
}

/// passkeys-store.js `transportsOf`: only a short list of short words is kept.
fn transports_of(v: Option<&Value>) -> Value {
    let a = v.and_then(Value::as_array).map(|a| a.iter().filter(|x| x.as_str().is_some_and(|s| jsjson::js_len(s) <= 16)).take(8).cloned().collect()).unwrap_or_default();
    Value::Array(a)
}

/// `c.x || null`
fn or_null(v: Option<&Value>) -> Value {
    v.filter(|v| truthy(v)).cloned().unwrap_or(Value::Null)
}

/// passkeys-store.js `listPasskeys`: what the owner sees, never the public key.
fn list_passkeys(db: &Value, uid: &str) -> Value {
    Value::Array(
        creds(db)
            .filter(|c| user_str(c, "userId") == Some(uid))
            .map(|c| {
                let mut o = Map::new();
                if let Some(id) = c.get("id") {
                    o.insert("id".into(), id.clone());
                }
                o.insert("name".into(), or_null(c.get("name")));
                o.insert("created".into(), or_null(c.get("created")));
                o.insert("lastUsed".into(), or_null(c.get("lastUsed")));
                o.insert("transports".into(), transports_of(c.get("transports")));
                Value::Object(o)
            })
            .collect(),
    )
}

/// `passwordWayIn(u)`: the password can sign in (and prove a change) only while PASSWORD_LOGIN is on.
fn password_way_in(sh: &Shared, u: &Value) -> bool {
    sh.cfg.password_login && has_password(u)
}

/// `otherWaysIn(u)`: the ways in besides passkeys (OIDC is not in the core image).
fn other_ways_in(sh: &Shared, u: &Value) -> usize {
    usize::from(password_way_in(sh, u))
}

/// `passkeyState(u)` as the fields of an answer, after `extra` (`{ ok: true, ...passkeyState(user) }`).
fn passkey_state(sh: &Shared, db: &Value, u: &Value, mut o: Map<String, Value>) -> Map<String, Value> {
    let uid = uid_of(u);
    let passkeys = list_passkeys(db, &uid);
    let n = passkeys.as_array().map_or(0, Vec::len);
    o.insert("passkeys".into(), passkeys);
    o.insert("password".into(), password_way_in(sh, u).into());
    o.insert("lastWayIn".into(), (n + other_ways_in(sh, u) <= 1).into());
    o
}

/// passkeys-store.js `passkeyRemovalRefused`: (status, error, code) when removing `id` would be refused.
fn removal_refused(db: &Value, uid: &str, id: &str, other: usize) -> Option<(u16, &'static str, &'static str)> {
    if !creds(db).any(|c| user_str(c, "id") == Some(id) && user_str(c, "userId") == Some(uid)) {
        return Some((404, "passkey not found", "not-found"));
    }
    if passkey_count(db, uid) + other < 2 {
        return Some((409, "this passkey is the only way into this profile", "last-way-in"));
    }
    None
}

fn refusal((status, error, code): (u16, &str, &str)) -> Response {
    reply(status, obj([("error", error.into()), ("code", code.into())]))
}

fn limit() -> Response {
    reply(409, obj([("error", format!("a profile can have at most {MAX_PASSKEYS} passkeys").into()), ("code", "passkey-limit".into())]))
}

fn challenge_expired() -> Response {
    reply(400, obj([("error", "challenge expired, try again".into()), ("code", "challenge-expired".into())]))
}

fn not_verified() -> Response {
    body::error_response(400, "not verified")
}

fn not_signed_in() -> Response {
    body::error_response(401, "not signed in")
}

/// `lastAdminLeaving(u)`: the only admin of an instance others use.
fn last_admin_leaving(sh: &Shared, db: &Value, u: &Value) -> bool {
    let admin = |u: &Value| crate::permissions::is_admin(&sh.cfg, u);
    admin(u) && db::users(db).len() > 1 && db::users(db).iter().filter(|u| admin(u)).count() <= 1
}

/// `sessionVersion(user)`: `user.sv || 0`.
fn session_version(u: &Value) -> Value {
    u.get("sv").filter(|v| truthy(v)).cloned().unwrap_or_else(|| 0.into())
}

fn random<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).expect("the OS random source");
    b
}

// ------------------------------------------------------------------------------------ ceremonies

/// server.js `verifyAnswer(e)`: a verify error as the answer's body; an RP_ID/ORIGIN mismatch says
/// which settings to fix (verify-error.js `verifyError`, `isMisconfigured`).
fn verify_answer(sh: &Shared, msg: &str) -> Response {
    let low = msg.to_lowercase();
    let misconfigured = ["unexpected rp id", "unexpected authentication response origin", "unexpected registration response origin"].iter().any(|m| low.contains(m));
    if !misconfigured {
        return reply(400, obj([("error", format!("verification failed: {msg}").into())]));
    }
    let error = format!("{msg}. This server is configured with RP_ID={} and ORIGIN={}, and both must match the address you opened. See docs/SELF_HOSTING.md.", webauthn::rp_id(), sh.cfg.origin);
    reply(400, obj([("error", error.into()), ("code", "origin-mismatch".into()), ("expected", sh.cfg.origin.clone().into())]))
}

/// `generateRegistrationOptions` as server.js calls it (@simplewebauthn/server 13.3.3): `user_id` is
/// the profile id, whose UTF-8 bytes are the user handle. Err for an excluded id that is not
/// base64url (simplewebauthn throws, Node's catch-all answers 500).
fn registration_options(challenge: &str, user_id: &str, name: Option<&Value>, exclude: &[(Value, Value)]) -> Result<Value, HttpError> {
    let mut user = Map::new();
    user.insert("id".into(), URL_SAFE_NO_PAD.encode(user_id.as_bytes()).into());
    if let Some(n) = name {
        user.insert("name".into(), n.clone());
    }
    // `userDisplayName = ''` when undefined
    user.insert("displayName".into(), name.cloned().unwrap_or_else(|| "".into()));
    let params: Vec<Value> = [-8, -7, -257].iter().map(|a| obj([("alg", (*a).into()), ("type", "public-key".into())])).collect();
    let mut ex = vec![];
    for (id, transports) in exclude {
        let s = id.as_str().unwrap_or("").replace('=', "");
        if !id.is_string() || !s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') {
            eprintln!("excludeCredential id \"{}\" is not a valid base64url string", js_str(Some(id)));
            return Err(HttpError::new(500, "server error"));
        }
        ex.push(obj([("id", s.into()), ("transports", transports.clone()), ("type", "public-key".into())]));
    }
    Ok(obj([
        ("challenge", challenge.into()),
        ("rp", obj([("name", webauthn::rp_name().into()), ("id", webauthn::rp_id().into())])),
        ("user", Value::Object(user)),
        ("pubKeyCredParams", Value::Array(params)),
        ("timeout", 60000.into()),
        ("attestation", "none".into()),
        ("excludeCredentials", Value::Array(ex)),
        ("authenticatorSelection", obj([("residentKey", "required".into()), ("userVerification", "preferred".into()), ("requireResidentKey", true.into())])),
        ("extensions", obj([("credProps", true.into())])),
        ("hints", Value::Array(vec![])),
    ]))
}

fn new_challenge() -> String {
    URL_SAFE_NO_PAD.encode(random::<32>())
}

/// `auditFail`: the line only when its windows have room (anonymous routes, so junk cannot flood the log).
fn audit_fail(cx: &Cx, ev: &str, reason: Option<&str>, rec: Rec) -> Vec<Rec> {
    let addr = limit_address(&cx.headers, cx.peer, trust_proxy());
    if cx.sh.with_core(|c| c.challenges.audit_fail_allowed(ev, reason, &addr, now_ms())) { vec![rec] } else { vec![] }
}

/// `body.credential` as the verify functions get it. simplewebauthn starts by destructuring it, so a
/// missing or null one fails with V8's own text.
fn credential(b: &Value) -> Result<&Value, String> {
    match b.get("credential") {
        None => Err("Cannot destructure property 'id' of 'response' as it is undefined.".into()),
        Some(Value::Null) => Err("Cannot destructure property 'id' of 'response' as it is null.".into()),
        Some(c) => Ok(c),
    }
}

fn expect<'a>(sh: &'a Shared, challenge: &'a str, rp_id: &'a str) -> Expect<'a> {
    Expect { challenge, origin: &sh.cfg.origin, rp_id }
}

/// `verifyRegistrationResponse` on `body.credential`: the new row's id, public key and counter, or
/// the refusal and its audit line (`ev`, through `fail`).
fn verify_new(sh: &Shared, b: &Value, challenge: &str) -> Result<(String, Vec<u8>, u32), (&'static str, Response)> {
    let rp = webauthn::rp_id();
    match credential(b).and_then(|c| webauthn::verify_registration(c, &expect(sh, challenge, &rp))) {
        Ok(Reg::Verified { id, public_key, counter }) => Ok((id, public_key, counter)),
        Ok(Reg::NotVerified) => Err(("not-verified", not_verified())),
        // e.message can echo attacker-supplied response fields, so only the reason code is logged
        Err(e) => Err(("verify-error", verify_answer(sh, &e))),
    }
}

fn response_transports(b: &Value) -> Value {
    transports_of(b.get("credential").and_then(|c| c.get("response")).and_then(|r| r.get("transports")))
}

// ------------------------------------------------------------------------------------ the routes

async fn register_options(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let sh = cx.sh.clone();
    let b = read(&mut ctx).await?;
    let name = jsjson::js_slice(js_trim(&text(b.get("name"))), 0, 40);
    if name.is_empty() {
        return Ok(body::error_response(400, "name required"));
    }
    let code = js_trim(&text(b.get("code"))).to_uppercase();
    if sh.cfg.invite_only && !sh.with_core(|c| invite_index(&c.db, &code).is_some()) {
        // the rejected code itself is never recorded
        let recs = audit_fail(&cx, "auth.register.denied", None, Rec::new("auth.register.denied").failed().name(&name).msg("invite-rejected"));
        bail!(cx, recs, reply(403, obj([("error", "a valid invite code is required".into()), ("code", "invite".into())])));
    }
    let uid = URL_SAFE_NO_PAD.encode(random::<12>());
    let challenge = new_challenge();
    let options = registration_options(&challenge, &uid, Some(&Value::from(name.clone())), &[])?;
    let cid = sh.with_core(|c| c.challenges.put(Challenge { kind: "register", challenge, name: Some(name), uid: Some(uid), code: Some(code), ..Default::default() }, now_ms()));
    Ok(reply(200, obj([("cid", cid.into()), ("options", options)])))
}

/// An invite that is still good: unused and not revoked.
fn invite_index(db: &Value, code: &str) -> Option<usize> {
    db.get("invites")?.as_array()?.iter().position(|i| user_str(i, "code") == Some(code) && !i.get("usedBy").is_some_and(truthy) && !i.get("revoked").is_some_and(truthy))
}

async fn register_verify(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let sh = cx.sh.clone();
    let b = read(&mut ctx).await?;
    let c = sh.with_core(|c| c.challenges.take(b.get("cid").and_then(Value::as_str), now_ms()));
    let Some(c) = c.filter(|c| c.kind == "register" && c.uid.is_some()) else {
        let recs = audit_fail(&cx, "auth.register.fail", None, Rec::new("auth.register.fail").failed().msg("challenge-expired"));
        bail!(cx, recs, challenge_expired());
    };
    let name = c.name.clone().unwrap_or_default();
    let (id, public_key, counter) = match verify_new(&sh, &b, &c.challenge) {
        Ok(v) => v,
        Err((why, r)) => {
            let recs = audit_fail(&cx, "auth.register.fail", None, Rec::new("auth.register.fail").failed().name(&name).msg(why));
            bail!(cx, recs, r);
        }
    };
    enum Out {
        Exists,
        Invite,
        Made { user: Value, public: Value, invite: Option<String>, first_admin: bool },
    }
    let uid = c.uid.clone().expect("checked above");
    let transports = response_transports(&b);
    // No await from the re-checks to the push: nothing can take the credential or the invite in between.
    let out = sh.with_core(|core| {
        if creds(&core.db).any(|r| user_str(r, "id") == Some(&id)) {
            return Out::Exists;
        }
        let inv = if sh.cfg.invite_only {
            match invite_index(&core.db, c.code.as_deref().unwrap_or("")) {
                Some(i) => Some(i),
                None => return Out::Invite,
            }
        } else {
            None
        };
        let created = iso(now_ms());
        let mut user = obj([("id", uid.clone().into()), ("name", name.clone().into()), ("created", created.clone().into())]);
        let mut invite = None;
        if let Some(i) = inv {
            let row = &mut core.db["invites"][i];
            let code = row.get("code").cloned().unwrap_or(Value::Null);
            user["invitedBy"] = code.clone();
            row["usedBy"] = uid.clone().into();
            row["usedAt"] = created.clone().into();
            invite = Some(js_str(Some(&code)));
        }
        let first_admin = crate::permissions::claim_first_admin(&sh.cfg, &core.db, &mut user);
        if !core.db.get("users").is_some_and(Value::is_array) {
            core.db["users"] = Value::Array(vec![]);
        }
        if let Some(us) = core.db.get_mut("users").and_then(Value::as_array_mut) {
            us.push(user.clone());
        }
        let row = obj([
            ("id", id.clone().into()),
            ("userId", uid.clone().into()),
            ("publicKey", webauthn::b64u(&public_key).into()),
            ("counter", counter.into()),
            ("transports", transports.clone()),
            // what Settings → Passkeys shows (#95)
            ("created", created.clone().into()),
            ("lastUsed", created.into()),
        ]);
        if let Some(cs) = creds_mut(&mut core.db) {
            cs.push(row);
        }
        let public = public_user(&sh, &core.db, &user);
        Out::Made { user, public, invite, first_admin }
    });
    match out {
        Out::Exists => {
            let recs = audit_fail(&cx, "auth.register.fail", Some("credential-exists"), Rec::new("auth.register.fail").failed().name(&name).msg("credential-exists"));
            bail!(cx, recs, body::error_response(409, "credential already registered"))
        }
        Out::Invite => {
            let recs = audit_fail(&cx, "auth.register.fail", Some("invite-invalid"), Rec::new("auth.register.fail").failed().name(&name).msg("invite-invalid"));
            bail!(cx, recs, reply(403, obj([("error", "invite code is no longer valid, ask for a new one".into()), ("code", "invite".into())])))
        }
        Out::Made { user, public, invite, first_admin } => {
            save(&sh, ctx.key).await?;
            let mut recs = vec![];
            if first_admin {
                recs.push(Rec::new("admin.first-user").user(&user));
            }
            let mut ok = Rec::new("auth.register.ok").user(&user);
            if let Some(code) = invite {
                ok = ok.msg(&code);
            }
            recs.push(ok);
            let cookies = mint(&sh).session_cookie(&user, None, now_ms());
            bail!(cx, recs, super::password::reply_with(200, obj([("user", public)]), cookies))
        }
    }
}

async fn login_options(ctx: Ctx) -> Result<Response, HttpError> {
    let challenge = new_challenge();
    let options = obj([
        ("rpId", webauthn::rp_id().into()),
        ("challenge", challenge.clone().into()),
        ("allowCredentials", Value::Array(vec![])),
        ("timeout", 60000.into()),
        ("userVerification", "preferred".into()),
    ]);
    let cid = ctx.sh.with_core(|c| c.challenges.put(Challenge { kind: "login", challenge, ..Default::default() }, now_ms()));
    Ok(reply(200, obj([("cid", cid.into()), ("options", options)])))
}

async fn login_verify(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let sh = cx.sh.clone();
    let b = read(&mut ctx).await?;
    let c = sh.with_core(|c| c.challenges.take(b.get("cid").and_then(Value::as_str), now_ms()));
    let Some(c) = c.filter(|c| c.kind == "login") else {
        let recs = audit_fail(&cx, "auth.login.fail", None, Rec::new("auth.login.fail").failed().msg("challenge-expired"));
        bail!(cx, recs, challenge_expired());
    };
    let cred_id = b.get("credential").and_then(|c| c.get("id")).and_then(Value::as_str).map(str::to_owned);
    let found = sh.with_core(|core| {
        let row = creds(&core.db).find(|r| cred_id.is_some() && user_str(r, "id") == cred_id.as_deref())?;
        let owner = user_str(row, "userId").unwrap_or("").to_owned();
        Some((owner.clone(), row.get("publicKey").cloned(), row.get("counter").cloned(), find_user(&core.db, &owner).cloned()))
    });
    let Some((owner, public_key, counter, user)) = found else {
        // No credential id in the log: it is a stable handle for one passkey.
        let recs = audit_fail(&cx, "auth.login.fail", None, Rec::new("auth.login.fail").failed().msg("unknown-credential"));
        bail!(cx, recs, reply(404, obj([("error", "unknown passkey, create a profile first".into()), ("code", "unknown-credential".into())])));
    };
    let cred_id = cred_id.expect("a row was found by it");
    let fail = |why: &str| {
        let mut r = Rec::new("auth.login.fail").failed();
        if let Some(u) = &user {
            r = r.user(u);
        }
        audit_fail(&cx, "auth.login.fail", None, r.uid(&owner).msg(why))
    };
    let rp = webauthn::rp_id();
    let pk = webauthn::b64u_dec(public_key.as_ref().and_then(Value::as_str).unwrap_or(""));
    let a = match credential(&b).and_then(|cr| webauthn::verify_authentication(cr, &expect(&sh, &c.challenge, &rp), &pk, counter.as_ref())) {
        Ok(a) => a,
        Err(e) => bail!(cx, fail("verify-error"), verify_answer(&sh, &e)),
    };
    if !a.verified {
        bail!(cx, fail("not-verified"), not_verified());
    }
    let (user, public) = sh.with_core(|core| {
        note_use(&mut core.db, &cred_id, None, a.new_counter, now_ms());
        let u = find_user(&core.db, &owner).cloned();
        let public = u.as_ref().map(|u| public_user(&sh, &core.db, u));
        (u, public)
    });
    save(&sh, ctx.key).await?;
    let Some(user) = user else {
        bail!(cx, vec![Rec::new("auth.login.fail").failed().uid(&owner).msg("user-missing")], body::error_response(500, "user missing"));
    };
    if user.get("disabled").is_some_and(truthy) {
        bail!(cx, vec![Rec::new("auth.login.fail").failed().user(&user).msg("account-disabled")], reply(403, obj([("error", "this account has been disabled".into()), ("code", "disabled".into())])));
    }
    let cookies = mint(&sh).session_cookie(&user, None, now_ms());
    bail!(cx, vec![Rec::new("auth.login.ok").user(&user)], super::password::reply_with(200, obj([("user", public.expect("a user")) ]), cookies))
}

async fn list(ctx: Ctx) -> Result<Response, HttpError> {
    let sh = &ctx.sh;
    let Some(s) = core_session::session_of(sh, ctx.req.headers()) else { return Ok(not_signed_in()) };
    let o = sh.with_core(|c| {
        let mut o = passkey_state(sh, &c.db, &s.user, Map::new());
        // the profile's own delete would be refused before any proof is looked at
        if last_admin_leaving(sh, &c.db, &s.user) {
            o.insert("deleteBlocked".into(), "last-admin".into());
        }
        o
    });
    Ok(reply(200, Value::Object(o)))
}

/// The session still belongs to `uid` (`readSession(req) === user`), read in the lock that acts on it.
fn still(sh: &Shared, cx: &Cx, db: &Value, uid: &str) -> Option<Value> {
    session_in(sh, &cx.headers, db, now_ms()).filter(|s| uid_of(&s.user) == uid).map(|s| s.user)
}

/// Adding one from Settings, step one: the proof, then the options. The challenge is good for five
/// minutes, for this profile, under this session version.
async fn add_options(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let sh = cx.sh.clone();
    let Some(s) = core_session::session_of(&sh, &cx.headers) else { return Ok(not_signed_in()) };
    let uid = uid_of(&s.user);
    let b = read(&mut ctx).await?;
    let Some(user) = sh.with_core(|c| find_user(&c.db, &uid).cloned()) else { return Ok(not_signed_in()) };
    if sh.with_core(|c| passkey_count(&c.db, &uid)) >= MAX_PASSKEYS {
        return Ok(limit());
    }
    let mut recs = vec![];
    let proof = match prove_owner(&cx, &user, &b, "passkey-add", &mut recs).await {
        Ok(p) => p,
        Err(r) => bail!(cx, recs, r),
    };
    let challenge = new_challenge();
    // Awaited: a sign-out everywhere, a disable or an admin reset may have ended this session.
    let made = sh.with_core(|c| {
        let user = still(&sh, &cx, &c.db, &uid)?;
        let exclude: Vec<(Value, Value)> = creds(&c.db).filter(|r| user_str(r, "userId") == Some(&uid)).map(|r| (r.get("id").cloned().unwrap_or(Value::Null), r.get("transports").filter(|v| truthy(v)).cloned().unwrap_or_else(|| Value::Array(vec![])))).collect();
        let options = registration_options(&challenge, &uid, user.get("name"), &exclude);
        let sv = session_version(&user);
        Some(options.map(|o| (o, sv)))
    });
    let Some(made) = made else { bail!(cx, recs, not_signed_in()) };
    if proof == Proof::Passkey {
        save(&sh, ctx.key).await?; // the confirming passkey's counter and last use
    }
    let (options, sv) = match made {
        Ok(v) => v,
        Err(e) => {
            log(&sh, &cx.headers, cx.peer, recs).await;
            return Err(e);
        }
    };
    let cid = sh.with_core(|c| c.challenges.put(Challenge { kind: "add", challenge, uid: Some(uid), sv: Some(sv), proof: Some(proof.name()), ..Default::default() }, now_ms()));
    bail!(cx, recs, reply(200, obj([("cid", cid.into()), ("options", options)])))
}

async fn add_verify(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let sh = cx.sh.clone();
    let Some(s) = core_session::session_of(&sh, &cx.headers) else { return Ok(not_signed_in()) };
    let user = s.user;
    let uid = uid_of(&user);
    let b = read(&mut ctx).await?;
    let cid = text(b.get("cid"));
    let c = sh.with_core(|c| c.challenges.take(Some(&cid), now_ms()));
    let Some(c) = c.filter(|c| c.kind == "add" && c.uid.as_deref() == Some(&uid)) else {
        bail!(cx, vec![Rec::new("auth.passkey.fail").failed().user(&user).msg("challenge-expired")], challenge_expired());
    };
    let (id, public_key, counter) = match verify_new(&sh, &b, &c.challenge) {
        Ok(v) => v,
        Err((why, r)) => bail!(cx, vec![Rec::new("auth.passkey.fail").failed().user(&user).msg(why)], r),
    };
    enum Out {
        Gone,
        Refused(&'static str, String),
        Added(Value, Map<String, Value>),
    }
    let transports = response_transports(&b);
    let name = passkey_name(b.get("name"));
    let out = sh.with_core(|core| {
        let Some(user) = still(&sh, &cx, &core.db, &uid).filter(|u| Some(session_version(u)) == c.sv) else { return Out::Gone };
        // passkeys-store.js addPasskeyRecord
        if creds(&core.db).any(|r| user_str(r, "id") == Some(&id)) {
            return Out::Refused("credential-exists", "credential already registered".into());
        }
        if passkey_count(&core.db, &uid) >= MAX_PASSKEYS {
            return Out::Refused("passkey-limit", format!("a profile can have at most {MAX_PASSKEYS} passkeys"));
        }
        let mut row = obj([
            ("id", id.clone().into()),
            ("userId", uid.clone().into()),
            ("publicKey", webauthn::b64u(&public_key).into()),
            ("counter", counter.into()),
            ("transports", transports.clone()),
            ("created", iso(now_ms()).into()),
        ]);
        if !name.is_empty() {
            row["name"] = name.clone().into();
        }
        if let Some(cs) = creds_mut(&mut core.db) {
            cs.push(row);
        }
        let mut ok = Map::new();
        ok.insert("ok".into(), true.into());
        Out::Added(user.clone(), passkey_state(&sh, &core.db, &user, ok))
    });
    match out {
        Out::Gone => bail!(cx, vec![], not_signed_in()),
        Out::Refused(code, error) => bail!(cx, vec![Rec::new("auth.passkey.fail").failed().user(&user).msg(code)], reply(409, obj([("error", error.into()), ("code", code.into())]))),
        Out::Added(user, o) => {
            save(&sh, ctx.key).await?;
            let mut rec = Rec::new("auth.passkey.add").user(&user);
            if let Some(p) = c.proof {
                rec = rec.msg(p);
            }
            bail!(cx, vec![rec], reply(200, Value::Object(o)))
        }
    }
}

async fn rename(mut ctx: Ctx) -> Result<Response, HttpError> {
    let sh = ctx.sh.clone();
    let Some(s) = core_session::session_of(&sh, ctx.req.headers()) else { return Ok(not_signed_in()) };
    let uid = uid_of(&s.user);
    let b = read(&mut ctx).await?;
    let id = text(b.get("id"));
    let clean = passkey_name(b.get("name"));
    let out = sh.with_core(|c| {
        let row = c.db.get_mut("creds").and_then(Value::as_array_mut)?.iter_mut().find(|r| user_str(r, "id") == Some(&id) && user_str(r, "userId") == Some(&uid))?;
        if !clean.is_empty() {
            row["name"] = clean.clone().into();
        } else if let Some(m) = row.as_object_mut() {
            m.shift_remove("name");
        }
        let user = find_user(&c.db, &uid).cloned().unwrap_or(s.user.clone());
        let mut ok = Map::new();
        ok.insert("ok".into(), true.into());
        Some(passkey_state(&sh, &c.db, &user, ok))
    });
    let Some(o) = out else { return Ok(refusal((404, "passkey not found", "not-found"))) };
    save(&sh, ctx.key).await?;
    Ok(reply(200, Value::Object(o)))
}

/// `?id=`: the credential id from the list. Never the last way in, checked before the proof (so a
/// refusal the list already decides costs no prompt) and again after it.
async fn remove(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let sh = cx.sh.clone();
    let Some(s) = core_session::session_of(&sh, &cx.headers) else { return Ok(not_signed_in()) };
    let uid = uid_of(&s.user);
    let id = url::Url::parse("http://x").and_then(|b| b.join(&ctx.req.uri().to_string())).ok().and_then(|u| u.query_pairs().find(|(k, _)| k == "id").map(|(_, v)| v.into_owned())).unwrap_or_default();
    let b = read(&mut ctx).await?;
    let Some(user) = sh.with_core(|c| find_user(&c.db, &uid).cloned()) else { return Ok(not_signed_in()) };
    if let Some(r) = sh.with_core(|c| removal_refused(&c.db, &uid, &id, other_ways_in(&sh, &user))) {
        return Ok(refusal(r));
    }
    let mut recs = vec![];
    let proof = match prove_owner(&cx, &user, &b, "passkey-remove", &mut recs).await {
        Ok(p) => p,
        Err(r) => bail!(cx, recs, r),
    };
    enum Out {
        Gone,
        Refused((u16, &'static str, &'static str)),
        Removed(Value, Option<String>, Map<String, Value>),
    }
    let out = sh.with_core(|c| {
        let Some(user) = still(&sh, &cx, &c.db, &uid) else { return Out::Gone };
        if let Some(r) = removal_refused(&c.db, &uid, &id, other_ways_in(&sh, &user)) {
            return Out::Refused(r);
        }
        let cs = creds_mut(&mut c.db).expect("a row was found above");
        let i = cs.iter().position(|r| user_str(r, "id") == Some(&id) && user_str(r, "userId") == Some(&uid)).expect("found above");
        let row = cs.remove(i);
        crate::device_link::drop_device_links(&mut c.db, &uid);
        let name = row.get("name").filter(|n| truthy(n)).map(|n| js_str(Some(n)));
        let mut ok = Map::new();
        ok.insert("ok".into(), true.into());
        Out::Removed(user.clone(), name, passkey_state(&sh, &c.db, &user, ok))
    });
    match out {
        Out::Gone => bail!(cx, recs, not_signed_in()),
        Out::Refused(r) => {
            if proof == Proof::Passkey {
                save(&sh, ctx.key).await?; // the confirming passkey's counter and last use
            }
            bail!(cx, recs, refusal(r))
        }
        Out::Removed(user, name, o) => {
            save(&sh, ctx.key).await?;
            let mut rec = Rec::new("auth.passkey.remove").user(&user);
            if let Some(n) = name {
                rec = rec.msg(&n);
            }
            recs.push(rec);
            bail!(cx, recs, reply(200, Value::Object(o)))
        }
    }
}

pub fn routes() -> &'static [Route] {
    &[
        Route { key: "POST /api/register/options", handler: |c| Box::pin(register_options(c)) },
        Route { key: "POST /api/register/verify", handler: |c| Box::pin(register_verify(c)) },
        Route { key: "POST /api/login/options", handler: |c| Box::pin(login_options(c)) },
        Route { key: "POST /api/login/verify", handler: |c| Box::pin(login_verify(c)) },
        Route { key: "GET /api/account/passkeys", handler: |c| Box::pin(list(c)) },
        Route { key: "POST /api/account/passkeys/options", handler: |c| Box::pin(add_options(c)) },
        Route { key: "POST /api/account/passkeys/verify", handler: |c| Box::pin(add_verify(c)) },
        Route { key: "POST /api/account/passkeys/rename", handler: |c| Box::pin(rename(c)) },
        Route { key: "DELETE /api/account/passkeys", handler: |c| Box::pin(remove(c)) },
    ]
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod tests {
    use super::*;
    use serde_json::json;

    /// The right-hand sides are what passkeys-store.js `passkeyName` gives in Node.
    #[test]
    fn passkey_names_are_cleaned_like_node() {
        let n = |v: Value| passkey_name(Some(&v));
        assert_eq!(n(json!("  My\tPhone \n ")), "My Phone");
        assert_eq!(n(json!("a\u{202e}b\u{200d}c\u{feff}d")), "ab\u{200d}cd");
        assert_eq!(n(json!("x\u{0}\u{7f}y")), "x y");
        assert_eq!(n(json!("a\u{3000}\u{a0}b")), "a b");
        assert_eq!(n(json!(5)), "");
        assert_eq!(jsjson::js_len(&n(json!("😀".repeat(30)))), 40);
    }

    #[test]
    fn transports_keep_a_short_list_of_short_words() {
        assert_eq!(transports_of(Some(&json!(["usb", 1, "x".repeat(17), "nfc", "a", "b", "c", "d", "e", "f", "g"]))), json!(["usb", "nfc", "a", "b", "c", "d", "e", "f"]));
        assert_eq!(transports_of(Some(&json!("usb"))), json!([]));
    }

    #[test]
    fn session_version_is_sv_or_zero() {
        assert_eq!(session_version(&json!({})), json!(0));
        assert_eq!(session_version(&json!({"sv": 0})), json!(0));
        assert_eq!(session_version(&json!({"sv": 3})), json!(3));
        assert_eq!(session_version(&json!({"sv": "2"})), json!("2"));
    }

    #[test]
    fn registration_options_match_simplewebauthn_shape() {
        let o = registration_options("ch", "uid1", Some(&json!("Ana")), &[(json!("ab=="), json!(["usb"]))]).unwrap();
        let s = String::from_utf8(jsjson::to_compact(&o)).unwrap();
        assert!(s.starts_with(r#"{"challenge":"ch","rp":{"name":"#), "{s}");
        assert!(s.contains(r#""user":{"id":"dWlkMQ","name":"Ana","displayName":"Ana"},"pubKeyCredParams":[{"alg":-8,"type":"public-key"},{"alg":-7,"type":"public-key"},{"alg":-257,"type":"public-key"}],"timeout":60000,"attestation":"none","excludeCredentials":[{"id":"ab","transports":["usb"],"type":"public-key"}],"authenticatorSelection":{"residentKey":"required","userVerification":"preferred","requireResidentKey":true},"extensions":{"credProps":true},"hints":[]}"#), "{s}");
        assert!(registration_options("ch", "u", None, &[(json!("a+b"), json!([]))]).is_err());
    }
}
