//! Password sign-in (server.js `passwordRoutes`, #118): sign in, sign up, set/change/remove a
//! password, an e-mail to sign in with, and the admin's reset code redeemed. The admin routes that
//! hand a code out (`POST /api/admin/user/password-reset` and the recovery codes) are AD1's.
//!
//! Where Node checks something, awaits, and checks again before changing anything, the second
//! check and the change here share one `core` lock, so nothing can slip in between. Audit lines are
//! collected while the lock is held and written after, from a blocking task (12.7.2).
use std::net::SocketAddr;
use std::sync::Arc;

use axum::http::HeaderMap;
use axum::response::Response;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::{Map, Value};

use super::{Ctx, Route};
use crate::audit::Event;
use crate::body::{self, HttpError, ReadOpts};
use crate::core::{Core, Shared};
use crate::core_session::{self, session_in};
use crate::db::{self, find_user};
use crate::db_mirror::truthy;
use crate::password::{self as pw, Busy, MAX_LENGTH, MIN_LENGTH, has_password, name_key};
use crate::rate_limit::{self, keep_account, limit_address, now_ms, too_many, trust_proxy};
use crate::session::js_trim;
use crate::session_mint::Mint;

/// Routes Node registers only while PASSWORD_LOGIN is on (`...(PASSWORD_LOGIN ? passwordRoutes : {})`):
/// with it off they are plain 404s, before the origin check and the throttle.
pub const GATED: [&str; 9] = [
    "POST /api/login/password", "POST /api/register/password", "GET /api/account/password", "POST /api/account/password",
    "DELETE /api/account/password", "POST /api/account/email", "DELETE /api/account/email",
    "POST /api/admin/user/password-reset", "POST /api/login/password-reset",
];

// ------------------------------------------------------------------------------------ small helpers

pub(super) fn obj<const N: usize>(pairs: [(&str, Value); N]) -> Value {
    Value::Object(Map::from_iter(pairs.into_iter().map(|(k, v)| (k.to_owned(), v))))
}

pub(super) fn reply(status: u16, v: Value) -> Response {
    body::json(status, &v)
}

pub(super) fn reply_with(status: u16, v: Value, cookies: Vec<String>) -> Response {
    let mut r = reply(status, v);
    for c in cookies {
        r.headers_mut().append("set-cookie", c.parse().expect("a cookie is ASCII"));
    }
    r
}

pub(super) fn not_signed_in() -> Response {
    body::error_response(401, "not signed in")
}

/// server.js `text()`: a string or a number as text, anything else empty.
pub(super) fn text(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(n @ Value::Number(_)) => String::from_utf8(jsjson::to_compact(n)).expect("json is utf-8"),
        _ => String::new(),
    }
}

/// `String(v || '')` for a stored name.
pub(super) fn js_str(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(v @ Value::Number(_)) if truthy(v) => text(Some(v)),
        Some(Value::Bool(true)) => "true".into(),
        Some(Value::Array(_) | Value::Object(_)) => "[object Object]".into(),
        _ => String::new(),
    }
}

pub(super) fn user_str<'a>(u: &'a Value, k: &str) -> Option<&'a str> {
    u.get(k).and_then(Value::as_str)
}

pub(super) fn uid_of(u: &Value) -> String {
    user_str(u, "id").unwrap_or("").to_owned()
}

pub(super) fn find_user_mut<'a>(db: &'a mut Value, uid: &str) -> Option<&'a mut Value> {
    db.get_mut("users")?.as_array_mut()?.iter_mut().find(|u| user_str(u, "id") == Some(uid))
}

/// `Date.now() < exp` for a stored expiry (`exp > Date.now()` with JS coercion of numbers and numeric strings).
fn in_future(v: Option<&Value>, now: f64) -> bool {
    match v {
        Some(Value::Number(n)) => n.as_f64().is_some_and(|e| e > now),
        Some(Value::String(s)) => crate::session_mint::js_number(s) > now,
        _ => false,
    }
}

/// `user.pw === rec` for a record read earlier. Node compares objects: a change, a reset or a removal
/// puts a new record in `pw` (or none), and only a rehash edits it in place. A record is told apart
/// by when it was set, which every writer stamps and a rehash keeps.
fn same_record(current: Option<&Value>, rec: &Value) -> bool {
    current.is_some_and(|c| c.get("set") == rec.get("set"))
}

/// `new Date().toISOString()`
pub(super) fn iso(ms: f64) -> String {
    jiff::Timestamp::from_millisecond(ms as i64).expect("a date in range").strftime("%Y-%m-%dT%H:%M:%S.%3fZ").to_string()
}

pub(super) fn mint(sh: &Shared) -> Mint {
    Mint::from_env(&sh.files.secret, sh.cfg.secure)
}

fn save_failed(key: &str, e: &crate::core::SaveError) -> HttpError {
    eprintln!("{key} {e}");
    HttpError::new(500, "server error")
}

/// Node's `saveDb()` after a change already made in memory under the `core` lock.
pub(super) async fn save(sh: &Arc<Shared>, key: &str) -> Result<(), HttpError> {
    sh.mutate(|_| ()).await.1.map_err(|e| save_failed(key, &e))
}

/// The 503 the catch-all gives a `BusyError`.
fn busy() -> Response {
    let mut r = reply(503, obj([("error", "the server is busy, try again in a moment".into()), ("code", "busy".into())]));
    r.headers_mut().insert("retry-after", "2".parse().expect("a number"));
    r
}

// ------------------------------------------------------------------------------------ audit

pub(super) struct Rec {
    ev: &'static str,
    fail: bool,
    user: Option<(String, String)>,
    uid: Option<String>,
    name: Option<String>,
    msg: Option<String>,
    act: Option<String>,
}

impl Rec {
    pub(super) fn new(ev: &'static str) -> Rec {
        Rec { ev, fail: false, user: None, uid: None, name: None, msg: None, act: None }
    }
    pub(super) fn failed(mut self) -> Rec {
        self.fail = true;
        self
    }
    pub(super) fn user(mut self, u: &Value) -> Rec {
        self.user = Some((uid_of(u), js_str(u.get("name"))));
        self
    }
    pub(super) fn name(mut self, n: &str) -> Rec {
        self.name = Some(n.to_owned());
        self
    }
    pub(super) fn msg(mut self, m: &str) -> Rec {
        self.msg = Some(m.to_owned());
        self
    }
    pub(super) fn act(mut self, a: &str) -> Rec {
        self.act = Some(a.to_owned());
        self
    }
    pub(super) fn uid(mut self, u: &str) -> Rec {
        self.uid = Some(u.to_owned());
        self
    }
}

/// server.js `audit(req, ev, fields)` for each, in order, from a blocking task: the append is file
/// I/O under the audit lock, which never nests inside `core`.
pub(super) async fn log(sh: &Arc<Shared>, h: &HeaderMap, peer: SocketAddr, recs: Vec<Rec>) {
    if recs.is_empty() || !sh.audit.cfg.on {
        return;
    }
    let ip = crate::audit::client_ip(sh.audit.cfg.ip, h, peer);
    let sh = sh.clone();
    let _ = tokio::task::spawn_blocking(move || {
        for r in &recs {
            let e = Event {
                ev: r.ev,
                fail: r.fail,
                user: r.user.as_ref().map(|(i, n)| (i.as_str(), n.as_str())),
                uid: r.uid.as_deref(),
                name: r.name.as_deref(),
                msg: r.msg.as_deref(),
                act: r.act.as_deref(),
                ..Default::default()
            };
            sh.audit.record(&e, ip.clone());
        }
    })
    .await;
}

// ------------------------------------------------------------------------------------ throttle

fn addr_of(h: &HeaderMap, peer: SocketAddr) -> String {
    limit_address(h, peer, trust_proxy())
}

/// `addressPaused`: the 429 when the caller's address is paused for `kind`.
fn address_paused(sh: &Shared, h: &HeaderMap, peer: SocketAddr, kind: &str) -> Option<Response> {
    let key = format!("{kind}|{}", addr_of(h, peer));
    let now = now_ms();
    let wait = sh.with_core(|c| c.limits.addr_fails.retry_after(&key, now));
    (wait > 0).then(|| too_many(wait))
}

/// `strikeAddress`: one wrong answer against the caller's address. The pause it starts, if any,
/// is recorded once.
fn strike(sh: &Shared, h: &HeaderMap, peer: SocketAddr, kind: &'static str) -> Vec<Rec> {
    let key = format!("{kind}|{}", addr_of(h, peer));
    let now = now_ms();
    let lock = sh.with_core(|c| c.limits.addr_fails.fail(&key, now, &|_| false));
    if lock > 0 { vec![Rec::new("auth.throttled").failed().msg(kind)] } else { vec![] }
}

/// `passwordAttempt`: one password check, counted as a failure for the account and the caller's
/// address before it runs, so checks sent side by side cannot all start under one allowance.
struct Check {
    key: String,
    by_name: rate_limit::Attempt,
    by_addr: rate_limit::Attempt,
}

fn attempt(sh: &Shared, h: &HeaderMap, peer: SocketAddr, key: &str) -> Result<Check, Response> {
    let addr = format!("password|{}", addr_of(h, peer));
    let now = now_ms();
    sh.with_core(|c| {
        let (db, m) = (&c.db, &mut c.limits);
        let wait = match m.account_fails.retry_after(key, now) {
            0 => m.addr_fails.retry_after(&addr, now),
            w => w,
        };
        if wait > 0 {
            return Err(too_many(wait));
        }
        let by_name = m.account_fails.attempt(key, now, &|k| keep_account(db, k));
        let by_addr = m.addr_fails.attempt(&addr, now, &|_| false);
        Ok(Check { key: key.to_owned(), by_name, by_addr })
    })
}

impl Check {
    /// Takes both counts back: the answer says nothing against the password (queue full, account
    /// disabled, password changed meanwhile).
    fn void(&mut self, sh: &Shared) {
        let now = now_ms();
        sh.with_core(|c| {
            c.limits.account_fails.undo(&mut self.by_name, now);
            c.limits.addr_fails.undo(&mut self.by_addr, now);
        });
    }
    /// A right password starts the name over; the address keeps whatever else it has run up.
    fn ok(&mut self, sh: &Shared) {
        let now = now_ms();
        sh.with_core(|c| {
            c.limits.account_fails.clear(&self.key);
            c.limits.addr_fails.undo(&mut self.by_addr, now);
        });
    }
    /// The audit lines of a wrong password. The line names the account only when there is one: what
    /// someone typed into the name field is sometimes their password.
    fn failed(&self, user: Option<&Value>, msg: &str, unknown: &str, ev: &'static str, act: Option<&str>) -> Vec<Rec> {
        let mut r = Rec::new(ev).failed();
        r = match user {
            Some(u) => r.user(u).msg(msg),
            None => r.msg(unknown),
        };
        if let Some(a) = act {
            r = r.act(a);
        }
        let mut out = vec![r];
        if self.by_name.lock > 0 {
            let l = Rec::new("auth.password.locked").failed();
            out.push(match user {
                Some(u) => l.user(u),
                None => l.msg(unknown),
            });
        }
        if self.by_addr.lock > 0 {
            out.push(Rec::new("auth.throttled").failed().msg("password"));
        }
        out
    }
    /// `passwordLength(pw) <= MAX_LENGTH && verifyPassword(pw, stored)`; a `Busy` takes the counts back.
    async fn verify(&mut self, sh: &Shared, p: &str, stored: Option<&str>) -> Result<bool, Busy> {
        if pw::password_length(p) > MAX_LENGTH {
            return Ok(false);
        }
        match pw::verify_password(p, stored).await {
            Ok(b) => Ok(b),
            Err(e) => {
                self.void(sh);
                Err(e)
            }
        }
    }
}

// ------------------------------------------------------------------------------------ db views

pub(super) fn passkey_count(db: &Value, uid: &str) -> usize {
    db.get("creds").and_then(Value::as_array).map_or(0, |cs| cs.iter().filter(|c| user_str(c, "userId") == Some(uid)).count())
}

/// `holdsName`: a password, or an unused reset code, keeps the profile's name.
fn holds_name(u: &Value, now: f64) -> bool {
    has_password(u) || u.get("pwReset").is_some_and(|r| truthy(r) && in_future(r.get("exp"), now))
}

/// `nameTaken(name, exceptId)`: another profile that holds this name, or signs in with it as an e-mail.
fn name_taken(db: &Value, name: &str, except: Option<&str>, now: f64) -> bool {
    let k = name_key(name);
    db::users(db).iter().any(|u| user_str(u, "id") != except && ((holds_name(u, now) && name_key(&js_str(u.get("name"))) == k) || user_str(u, "email") == Some(&k)))
}

fn email_taken(db: &Value, e: &str, except: Option<&str>, now: f64) -> bool {
    db::users(db).iter().any(|u| user_str(u, "id") != except && (user_str(u, "email") == Some(e) || (holds_name(u, now) && name_key(&js_str(u.get("name"))) == e)))
}

/// `passwordHolder`
fn password_holder<'a>(db: &'a Value, k: &str) -> Option<&'a Value> {
    db::users(db).iter().find(|u| has_password(u) && name_key(&js_str(u.get("name"))) == k)
}

/// `emailHolder`
fn email_holder<'a>(db: &'a Value, e: &str) -> Option<&'a Value> {
    db::users(db).iter().find(|u| has_password(u) && user_str(u, "email") == Some(e))
}

/// `loginTarget(body)`: who a sign-in body names. `key` is what wrong passwords are counted against:
/// the account when there is one, otherwise the identifier as folded, so an unknown one is paused
/// exactly like a known one.
struct Target {
    k: String,
    only_email: bool,
}

impl Target {
    fn of(body: &Value) -> Option<Target> {
        let only_email = body.get("identifier").is_none() && body.get("name").is_none();
        let first = ["identifier", "name", "email"].iter().find_map(|f| body.get(*f).filter(|v| !v.is_null()));
        let k = name_key(&jsjson::js_slice(&text(first), 0, 300));
        (!k.is_empty()).then_some(Target { k, only_email })
    }
    fn is_email(&self) -> bool {
        self.k.contains('@')
    }
    fn resolve<'a>(&self, db: &'a Value) -> Option<&'a Value> {
        (if self.is_email() { email_holder(db, &self.k) } else { None }).or_else(|| if self.only_email { None } else { password_holder(db, &self.k) })
    }
    fn key(&self, db: &Value) -> String {
        match self.resolve(db) {
            Some(u) => format!("acct:{}", uid_of(u)),
            None => format!("id:{}", self.k),
        }
    }
}

/// `publicUser(u)`
pub(super) fn public_user(sh: &Shared, db: &Value, u: &Value) -> Value {
    let mut o = Map::new();
    for k in ["id", "name"] {
        if let Some(v) = u.get(k) {
            o.insert(k.into(), v.clone());
        }
    }
    o.insert("admin".into(), crate::permissions::is_admin(&sh.cfg, u).into());
    if crate::permissions::is_owner(&sh.cfg, db, u) {
        o.insert("owner".into(), true.into());
    }
    Value::Object(o)
}

/// `sessionVersion(user) + 1` with JS's arithmetic: `(user.sv || 0) + 1`. A number stays a number; a value
/// that is no number keeps being one no session version equals (a string gets a "1" on its end, as in JS).
fn next_sv(v: Option<&Value>) -> Value {
    let from = |f: f64| if f.fract() == 0.0 && f.abs() < 9e15 { Value::from(f as i64) } else { serde_json::Number::from_f64(f).map_or(Value::Null, Value::Number) };
    match v {
        Some(Value::Number(n)) => from(n.as_f64().filter(|f| *f != 0.0).unwrap_or(0.0) + 1.0),
        Some(Value::String(s)) if !s.is_empty() => format!("{s}1").into(),
        Some(Value::Bool(true)) => 2.into(),
        Some(Value::Array(_) | Value::Object(_)) => format!("{}1", js_str(v)).into(),
        _ => 1.into(),
    }
}

/// `setPassword(user, h)`: a new record, never an edit of the old one; every other session of the
/// account ends (`sv` up), pending pairing codes and device links with them.
fn set_password(c: &mut Core, uid: &str, h: &str, now: f64) {
    if let Some(u) = find_user_mut(&mut c.db, uid) {
        // a record is told apart by its `set` (same_record), so two in one millisecond get distinct ones
        let old = u.get("pw").and_then(|p| p.get("set")).cloned();
        let mut set = iso(now);
        if old.as_ref().and_then(Value::as_str) == Some(&set) {
            set = iso(now + 1.0);
        }
        u["pw"] = obj([("h", h.into()), ("set", set.into())]);
        if let Some(m) = u.as_object_mut() {
            m.shift_remove("pwReset");
        }
        u["sv"] = next_sv(u.get("sv"));
    }
    crate::pairing::drop_for_user(&mut c.pairing, uid);
    crate::device_link::drop_device_links(&mut c.db, uid);
}

fn policy_error(problem: &str) -> Response {
    let msg = match problem {
        "too-short" => format!("the password needs at least {MIN_LENGTH} characters"),
        "too-long" => format!("the password can have at most {MAX_LENGTH} characters"),
        _ => "this password is too easy to guess".to_owned(),
    };
    reply(400, obj([("error", msg.into()), ("code", problem.into())]))
}

fn taken() -> Response {
    reply(409, obj([("error", "another profile already signs in with this name".into()), ("code", "name-taken".into())]))
}

fn email_invalid() -> Response {
    reply(400, obj([("error", "that is not an e-mail address".into()), ("code", "email-invalid".into())]))
}

fn email_in_use() -> Response {
    reply(409, obj([("error", "another profile already uses this e-mail address".into()), ("code", "email-taken".into())]))
}

fn wrong() -> Response {
    reply(401, obj([("error", "wrong name or password".into()), ("code", "bad-credentials".into())]))
}

// ------------------------------------------------------------------------------------ proveOwner

/// `proveOwner`: proof that whoever holds this session is the account's owner right now, for the
/// changes that add or take away a lasting way in. A passkey assertion, or the current password.
#[derive(Clone, Copy, PartialEq)]
pub(super) enum Proof {
    Password,
    Passkey,
}

impl Proof {
    pub(super) fn name(&self) -> &'static str {
        match self {
            Proof::Password => "password",
            Proof::Passkey => "passkey",
        }
    }
}

/// `passkeyStepUp`: a passkey assertion made just now by the signed-in account itself, on a `login`
/// challenge, by one of this account's passkeys. The challenge is spent whatever its kind (as
/// `takeChallenge` does). On success the passkey's counter and last use change in memory, and the
/// caller saves them where Node does (`if (proof === 'passkey') saveDb()`).
async fn passkey_step_up(sh: &Shared, user: &Value, body: &Value) -> bool {
    let uid = uid_of(user);
    let Some(cred_id) = body.get("credential").and_then(|c| c.get("id")).and_then(Value::as_str) else {
        // `c?.kind === 'login' && db.creds.find(x => x.id === undefined ...)`: no row has no id
        sh.with_core(|c| c.challenges.take(body.get("cid").and_then(Value::as_str), now_ms()));
        return false;
    };
    let found = sh.with_core(|c| {
        let ch = c.challenges.take(body.get("cid").and_then(Value::as_str), now_ms()).filter(|ch| ch.kind == "login")?;
        let row = super::passkeys::creds(&c.db).find(|r| user_str(r, "id") == Some(cred_id) && user_str(r, "userId") == Some(&uid))?;
        Some((ch.challenge, row.get("publicKey").cloned(), row.get("counter").cloned()))
    });
    let Some((challenge, Some(Value::String(pk)), counter)) = found else { return false };
    let e = crate::webauthn::Expect { challenge: &challenge, origin: &sh.cfg.origin, rp_id: &crate::webauthn::rp_id() };
    match crate::webauthn::verify_authentication(&body["credential"], &e, &crate::webauthn::b64u_dec(&pk), counter.as_ref()) {
        Ok(a) if a.verified => {
            // Node writes into the row it found before the await, even if it was removed meanwhile
            sh.with_core(|c| super::passkeys::note_use(&mut c.db, cred_id, Some(&uid), a.new_counter, now_ms()));
            true
        }
        _ => false,
    }
}

pub(super) async fn prove_owner(cx: &Cx, user: &Value, body: &Value, act: &str, recs: &mut Vec<Rec>) -> Result<Proof, Response> {
    let sh = &cx.sh;
    // `body.provider === true && oidcApi`: OIDC is not in the core image
    if body.get("credential").is_some_and(truthy) {
        if passkey_step_up(sh, user, body).await {
            return Ok(Proof::Passkey);
        }
        recs.push(Rec::new("auth.proof.fail").failed().user(user).msg("step-up-failed").act(act));
        return Err(reply(403, obj([("error", "the passkey could not be verified".into()), ("code", "passkey".into())])));
    }
    // passwordWayIn(user): `PASSWORD_LOGIN && hasPassword(u)`
    if !(sh.cfg.password_login && has_password(user)) {
        return Err(reply(403, obj([("error", "confirm with your passkey first".into()), ("code", "passkey-required".into())])));
    }
    let wrong_current = || reply(403, obj([("error", "your current password is not right".into()), ("code", "current-wrong".into())]));
    let current = body.get("current").and_then(Value::as_str).unwrap_or("");
    if current.is_empty() {
        return Err(reply(403, obj([("error", "enter your current password".into()), ("code", "current-required".into())])));
    }
    let uid = uid_of(user);
    let mut check = attempt(sh, &cx.headers, cx.peer, &format!("acct:{uid}"))?;
    let rec = user.get("pw").cloned().unwrap_or(Value::Null);
    let verified = match check.verify(sh, current, rec.get("h").and_then(Value::as_str)).await {
        Ok(v) => v,
        Err(Busy) => return Err(busy()),
    };
    if !verified {
        recs.extend(check.failed(Some(user), "bad-current", "unknown-name", "auth.proof.fail", Some(act)));
        return Err(wrong_current());
    }
    // changed or removed while it was being checked: it is no longer the current password
    if !sh.with_core(|c| same_record(find_user(&c.db, &uid).and_then(|u| u.get("pw")), &rec)) {
        check.void(sh);
        return Err(wrong_current());
    }
    check.ok(sh);
    Ok(Proof::Password)
}

// ------------------------------------------------------------------------------------ the routes

pub(super) async fn read(ctx: &mut Ctx) -> Result<Value, HttpError> {
    Ok(body::read_json(&mut ctx.req, ReadOpts::default()).await?)
}

/// What a handler needs after the body is read, without the request (which is not `Sync`).
pub(super) struct Cx {
    pub(super) sh: Arc<Shared>,
    pub(super) peer: SocketAddr,
    pub(super) key: &'static str,
    pub(super) headers: HeaderMap,
}

impl Cx {
    pub(super) fn of(ctx: &Ctx) -> Cx {
        Cx { sh: ctx.sh.clone(), peer: ctx.peer, key: ctx.key, headers: ctx.req.headers().clone() }
    }
}

/// Ends a handler: writes what it collected, then answers.
pub(super) async fn done(cx: &Cx, recs: Vec<Rec>, r: Response) -> Result<Response, HttpError> {
    log(&cx.sh, &cx.headers, cx.peer, recs).await;
    Ok(r)
}

/// A `Rec` list, then an early answer.
macro_rules! bail {
    ($cx:expr, $recs:expr, $resp:expr) => {
        return done(&$cx, $recs, $resp).await
    };
}

async fn login(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let (headers, sh) = (cx.headers.clone(), cx.sh.clone());
    let b = read(&mut ctx).await?;
    let target = Target::of(&b);
    let password = b.get("password").and_then(Value::as_str).unwrap_or("");
    let Some(target) = target.filter(|_| !password.is_empty()) else {
        return Ok(reply(400, obj([("error", "name and password required".into()), ("code", "missing".into())])));
    };
    let (key, user) = sh.with_core(|c| (target.key(&c.db), target.resolve(&c.db).cloned()));
    let mut check = match attempt(&sh, &headers, ctx.peer, &key) {
        Ok(c) => c,
        Err(r) => return Ok(r),
    };
    let rec = user.as_ref().and_then(|u| u.get("pw").cloned());
    let ok = match check.verify(&sh, password, rec.as_ref().and_then(|r| r.get("h")).and_then(Value::as_str)).await {
        Ok(v) => v,
        Err(Busy) => return Ok(busy()),
    };
    if !ok {
        let recs = check.failed(user.as_ref(), "bad-password", if target.is_email() { "unknown-email" } else { "unknown-name" }, "auth.password.fail", None);
        bail!(cx, recs, wrong());
    }
    let user = user.expect("a right password has an account");
    let uid = uid_of(&user);
    let rec = rec.expect("an account with a password");
    // Right for the password read before the await, which a change, an admin reset or a removal may
    // have replaced since (each puts a new record in `pw` or none; only a rehash edits it in place).
    let still = |c: &Core, rec: &Value| {
        find_user(&c.db, &uid).is_some_and(|u| has_password(u) && same_record(u.get("pw"), rec)) && target.resolve(&c.db).is_some_and(|u| user_str(u, "id") == Some(&uid))
    };
    let (live, disabled) = sh.with_core(|c| (still(c, &rec), find_user(&c.db, &uid).is_some_and(|u| u.get("disabled").is_some_and(truthy))));
    if !live {
        check.void(&sh);
        return Ok(wrong());
    }
    if disabled {
        check.void(&sh);
        bail!(cx, vec![Rec::new("auth.password.fail").failed().user(&user).msg("account-disabled")], reply(403, obj([("error", "this account has been disabled".into()), ("code", "disabled".into())])));
    }
    check.ok(&sh);
    // A hash made with older parameters is replaced now, while the password is at hand.
    if pw::needs_rehash(rec.get("h").and_then(Value::as_str)) {
        // a full queue only means this one is not replaced now
        if let Ok(h) = pw::hash_password(password).await {
            let swapped = sh.with_core(|c| {
                if !still(c, &rec) {
                    return false;
                }
                if let Some(p) = find_user_mut(&mut c.db, &uid).and_then(|u| u.get_mut("pw")) {
                    p["h"] = h.into();
                }
                true
            });
            if swapped {
                save(&sh, ctx.key).await?;
            }
        }
        // the same question again: the password may have changed while the new hash was made
        if !sh.with_core(|c| still(c, &rec)) {
            return Ok(wrong());
        }
    }
    let (public, cookies) = sh.with_core(|c| {
        let u = find_user(&c.db, &uid).expect("still() held").clone();
        (public_user(&sh, &c.db, &u), mint(&sh).session_cookie(&u, None, now_ms()))
    });
    bail!(cx, vec![Rec::new("auth.password.ok").user(&user)], reply_with(200, obj([("user", public)]), cookies));
}

async fn register(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let (headers, sh) = (cx.headers.clone(), cx.sh.clone());
    let b = read(&mut ctx).await?;
    let name = jsjson::js_slice(js_trim(&text(b.get("name"))), 0, 40);
    if name.is_empty() {
        return Ok(reply(400, obj([("error", "name required".into()), ("code", "missing".into())])));
    }
    let code = js_trim(&text(b.get("code"))).to_uppercase();
    let invite_only = sh.cfg.invite_only;
    let invite_ok = |db: &Value| {
        db.get("invites").and_then(Value::as_array).is_some_and(|is| is.iter().any(|i| user_str(i, "code") == Some(&code) && !i.get("usedBy").is_some_and(truthy) && !i.get("revoked").is_some_and(truthy)))
    };
    if invite_only && let Some(r) = address_paused(&sh, &headers, ctx.peer, "signup") {
        return Ok(r);
    }
    if invite_only && !sh.with_core(|c| invite_ok(&c.db)) {
        let mut recs = vec![Rec::new("auth.register.denied").failed().name(&name).msg("invite-rejected")];
        recs.extend(strike(&sh, &headers, ctx.peer, "signup"));
        bail!(cx, recs, reply(403, obj([("error", "a valid invite code is required".into()), ("code", "invite".into())])));
    }
    let password = b.get("password").and_then(Value::as_str);
    if let Some(p) = pw::password_problem(password, &name) {
        return Ok(policy_error(p));
    }
    // A name is also matched against every sign-in e-mail, so a name that is an address is the
    // e-mail question asked through the name field: it waits for the hash and counts against the
    // address like the e-mail field does.
    let name_is_address = name.contains('@');
    if name_is_address && let Some(r) = address_paused(&sh, &headers, ctx.peer, "email") {
        return Ok(r);
    }
    if !name_is_address && sh.with_core(|c| name_taken(&c.db, &name, None, now_ms())) {
        return Ok(taken());
    }
    let email_given = b.get("email").and_then(Value::as_str).is_some_and(|e| !js_trim(e).is_empty());
    let email = if email_given { b.get("email").and_then(Value::as_str).and_then(pw::normalize_email) } else { None };
    if email_given && email.is_none() {
        return Ok(email_invalid());
    }
    if email.is_some() && let Some(r) = address_paused(&sh, &headers, ctx.peer, "email") {
        return Ok(r);
    }
    let h = match pw::hash_password(password.expect("the policy took it")).await {
        Ok(h) => h,
        Err(Busy) => return Ok(busy()),
    };
    // No await from here to the push: nothing can take the name, the address or the invite in between.
    enum Out {
        Invite,
        Name,
        Email,
        Made { user: Value, invite: Option<String>, first_admin: bool },
    }
    let (out, public) = sh.with_core(|c| {
        let now = now_ms();
        let inv = if invite_only {
            let found = c.db.get("invites").and_then(Value::as_array).and_then(|is| {
                is.iter().position(|i| user_str(i, "code") == Some(&code) && !i.get("usedBy").is_some_and(truthy) && !i.get("revoked").is_some_and(truthy))
            });
            match found {
                Some(i) => Some(i),
                None => return (Out::Invite, Value::Null),
            }
        } else {
            None
        };
        if name_taken(&c.db, &name, None, now) {
            return (Out::Name, Value::Null);
        }
        if email.as_deref().is_some_and(|e| email_taken(&c.db, e, None, now)) {
            return (Out::Email, Value::Null);
        }
        let created = iso(now);
        let id = URL_SAFE_NO_PAD.encode(random12());
        let mut user = obj([("id", id.clone().into()), ("name", name.clone().into()), ("created", created.clone().into()), ("pw", obj([("h", h.clone().into()), ("set", created.clone().into())]))]);
        if let Some(e) = &email {
            user["email"] = e.clone().into();
        }
        let mut invite_code = None;
        if let Some(i) = inv {
            let row = &mut c.db["invites"][i];
            let code = user_str(row, "code").unwrap_or("").to_owned();
            user["invitedBy"] = code.clone().into();
            row["usedBy"] = id.into();
            row["usedAt"] = created.into();
            invite_code = Some(code);
        }
        let first_admin = crate::permissions::claim_first_admin(&sh.cfg, &c.db, &mut user);
        if let Some(us) = c.db.get_mut("users").and_then(Value::as_array_mut) {
            us.push(user.clone());
        }
        let public = public_user(&sh, &c.db, &user);
        (Out::Made { user, invite: invite_code, first_admin }, public)
    });
    match out {
        Out::Invite => bail!(cx, vec![Rec::new("auth.register.fail").failed().name(&name).msg("invite-invalid")], reply(403, obj([("error", "invite code is no longer valid, ask for a new one".into()), ("code", "invite".into())]))),
        Out::Name => {
            // No name in the row: it is an address, and the log keeps none.
            let mut recs = vec![];
            if name_is_address {
                recs.extend(strike(&sh, &headers, ctx.peer, "email"));
                recs.push(Rec::new("auth.register.fail").failed().msg("email-taken"));
            }
            bail!(cx, recs, taken())
        }
        Out::Email => {
            let mut recs = strike(&sh, &headers, ctx.peer, "email");
            recs.push(Rec::new("auth.register.fail").failed().name(&name).msg("email-taken"));
            bail!(cx, recs, email_in_use())
        }
        Out::Made { user, invite, first_admin } => {
            save(&sh, ctx.key).await?;
            let mut recs = vec![];
            if first_admin {
                recs.push(Rec::new("admin.first-user").user(&user));
            }
            let msg = invite.map_or("password".to_owned(), |c| format!("{c} · password"));
            recs.push(Rec::new("auth.register.ok").user(&user).msg(&msg));
            let cookies = mint(&sh).session_cookie(&user, None, now_ms());
            bail!(cx, recs, reply_with(200, obj([("user", public)]), cookies))
        }
    }
}

fn random12() -> [u8; 12] {
    let mut b = [0u8; 12];
    getrandom::fill(&mut b).expect("the OS random source");
    b
}

async fn account_get(ctx: Ctx) -> Result<Response, HttpError> {
    let sh = &ctx.sh;
    let Some(s) = core_session::session_of(sh, ctx.req.headers()) else { return Ok(not_signed_in()) };
    let u = &s.user;
    let (count, taken) = sh.with_core(|c| (passkey_count(&c.db, &uid_of(u)), name_taken(&c.db, &js_str(u.get("name")), Some(&uid_of(u)), now_ms())));
    let pw = u.get("pw");
    let set_at = pw.and_then(|p| p.get("set")).filter(|v| truthy(v)).cloned().unwrap_or(Value::Null);
    // Only the owner's own session is ever handed their address.
    let email = u.get("email").filter(|v| truthy(v)).cloned().unwrap_or(Value::Null);
    let mut o = Map::new();
    o.insert("set".into(), has_password(u).into());
    o.insert("setAt".into(), set_at);
    o.insert("passkeys".into(), count.into());
    if let Some(n) = u.get("name") {
        o.insert("name".into(), n.clone());
    }
    o.insert("nameTaken".into(), taken.into());
    o.insert("email".into(), email);
    Ok(reply(200, Value::Object(o)))
}

async fn account_set(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let (headers, sh) = (cx.headers.clone(), cx.sh.clone());
    let Some(s) = core_session::session_of(&sh, &headers) else { return Ok(not_signed_in()) };
    let user = s.user;
    let uid = uid_of(&user);
    let uname = js_str(user.get("name"));
    let b = read(&mut ctx).await?;
    if let Some(p) = pw::password_problem(b.get("next").and_then(Value::as_str), &uname) {
        return Ok(policy_error(p));
    }
    // the profile as it is after the body arrived
    let Some(user) = sh.with_core(|c| find_user(&c.db, &uid).cloned()) else { return Ok(not_signed_in()) };
    if sh.with_core(|c| name_taken(&c.db, &uname, Some(&uid), now_ms())) {
        return Ok(taken());
    }
    let mut recs = vec![];
    let proof = match prove_owner(&cx, &user, &b, "password", &mut recs).await {
        Ok(p) => p,
        Err(r) => bail!(cx, recs, r),
    };
    let h = match pw::hash_password(b.get("next").and_then(Value::as_str).expect("the policy took it")).await {
        Ok(h) => h,
        Err(Busy) => bail!(cx, recs, busy()),
    };
    // Everything above awaited: an admin reset, a disable or "sign out everywhere" may have ended
    // this session in the meantime, and a password set now would outlive that.
    enum Out {
        Gone,
        Taken,
        Set { first: bool, user: Value },
    }
    let out = sh.with_core(|c| {
        let now = now_ms();
        let still = session_in(&sh, &headers, &c.db, now).is_some_and(|s| uid_of(&s.user) == uid);
        if !still {
            return Out::Gone;
        }
        if name_taken(&c.db, &uname, Some(&uid), now) {
            return Out::Taken;
        }
        let first = !find_user(&c.db, &uid).is_some_and(has_password);
        set_password(c, &uid, &h, now);
        // whatever pause wrong guesses put on this account was about a password that no longer exists
        c.limits.account_fails.clear(&format!("acct:{uid}"));
        Out::Set { first, user: find_user(&c.db, &uid).cloned().expect("just set") }
    });
    match out {
        Out::Gone => bail!(cx, recs, not_signed_in()),
        Out::Taken => bail!(cx, recs, taken()),
        Out::Set { first, user } => {
            save(&sh, ctx.key).await?;
            recs.push(Rec::new(if first { "auth.password.set" } else { "auth.password.change" }).user(&user).msg(proof.name()));
            // This session carries on under the new version: a new cookie, or a new token for a phone.
            let m = mint(&sh);
            let r = if s.bearer {
                reply(200, obj([("ok", true.into()), ("token", m.make_session(&user, "b", None, now_ms()).into())]))
            } else {
                reply_with(200, obj([("ok", true.into())]), m.session_cookie(&user, None, now_ms()))
            };
            bail!(cx, recs, r)
        }
    }
}

async fn account_remove(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let (headers, sh) = (cx.headers.clone(), cx.sh.clone());
    let Some(s) = core_session::session_of(&sh, &headers) else { return Ok(not_signed_in()) };
    let uid = uid_of(&s.user);
    let b = read(&mut ctx).await?;
    let last_way_in = || reply(409, obj([("error", "the password is the only way into this profile".into()), ("code", "last-way-in".into())]));
    let ok = || reply(200, obj([("ok", true.into())]));
    // the profile as it is after the body arrived
    let Some(user) = sh.with_core(|c| find_user(&c.db, &uid).cloned()) else { return Ok(not_signed_in()) };
    if !has_password(&user) {
        return Ok(ok());
    }
    if sh.with_core(|c| passkey_count(&c.db, &uid)) == 0 {
        return Ok(last_way_in());
    }
    let mut recs = vec![];
    let proof = match prove_owner(&cx, &user, &b, "password-remove", &mut recs).await {
        Ok(p) => p,
        Err(r) => bail!(cx, recs, r),
    };
    // Everything above awaited: the session may have ended, and the last passkey may have been
    // removed by a request that ran alongside this one.
    enum Out {
        Gone,
        NoPassword,
        Last,
        Removed(Value),
    }
    let out = sh.with_core(|c| {
        if !session_in(&sh, &headers, &c.db, now_ms()).is_some_and(|s| uid_of(&s.user) == uid) {
            return Out::Gone;
        }
        let Some(u) = find_user(&c.db, &uid) else { return Out::Gone };
        if !has_password(u) {
            return Out::NoPassword;
        }
        if passkey_count(&c.db, &uid) == 0 {
            return Out::Last;
        }
        let u = find_user_mut(&mut c.db, &uid).expect("found above");
        let snapshot = u.clone();
        if let Some(m) = u.as_object_mut() {
            m.shift_remove("pw");
        }
        Out::Removed(snapshot)
    });
    match out {
        Out::Gone => bail!(cx, recs, not_signed_in()),
        Out::NoPassword | Out::Last if proof == Proof::Passkey => {
            // the confirming passkey's counter and last use
            save(&sh, ctx.key).await?;
            bail!(cx, recs, if matches!(out, Out::Last) { last_way_in() } else { ok() })
        }
        Out::NoPassword => bail!(cx, recs, ok()),
        Out::Last => bail!(cx, recs, last_way_in()),
        Out::Removed(user) => {
            save(&sh, ctx.key).await?;
            recs.push(Rec::new("auth.password.remove").user(&user));
            bail!(cx, recs, ok())
        }
    }
}

/// `removeEmail`: taking the address away; the profile then signs in by its name only.
async fn remove_email(cx: &Cx, user: &Value, b: &Value) -> Result<Response, HttpError> {
    let sh = &cx.sh;
    let headers = &cx.headers;
    let uid = uid_of(user);
    let ok = || reply(200, obj([("ok", true.into()), ("email", Value::Null)]));
    if !user.get("email").is_some_and(truthy) {
        return Ok(ok());
    }
    let mut recs = vec![];
    let proof = match prove_owner(cx, user, b, "email-remove", &mut recs).await {
        Ok(p) => p,
        Err(r) => bail!(cx, recs, r),
    };
    let gone = sh.with_core(|c| {
        if !session_in(sh, headers, &c.db, now_ms()).is_some_and(|s| uid_of(&s.user) == uid) {
            return None;
        }
        let u = find_user_mut(&mut c.db, &uid)?;
        let snapshot = u.clone();
        if let Some(m) = u.as_object_mut() {
            m.shift_remove("email");
        }
        Some(snapshot)
    });
    let Some(user) = gone else { bail!(cx, recs, not_signed_in()) };
    save(sh, cx.key).await?;
    recs.push(Rec::new("auth.email.remove").user(&user).msg(proof.name()));
    bail!(cx, recs, ok())
}

async fn email_set(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let (headers, sh) = (cx.headers.clone(), cx.sh.clone());
    let Some(s) = core_session::session_of(&sh, &headers) else { return Ok(not_signed_in()) };
    let uid = uid_of(&s.user);
    let b = read(&mut ctx).await?;
    // the profile as it is after the body arrived
    let Some(user) = sh.with_core(|c| find_user(&c.db, &uid).cloned()) else { return Ok(not_signed_in()) };
    let blank = match b.get("email") {
        None | Some(Value::Null) => true,
        Some(Value::String(e)) => js_trim(e).is_empty(),
        _ => false,
    };
    if blank {
        return remove_email(&cx, &user, &b).await;
    }
    let Some(email) = b.get("email").and_then(Value::as_str).and_then(pw::normalize_email) else { return Ok(email_invalid()) };
    if user_str(&user, "email") == Some(&email) {
        return Ok(reply(200, obj([("ok", true.into()), ("email", email.into())])));
    }
    let acct = format!("email|acct:{uid}");
    // `wait > 0 || addressPaused(...)`: the account's own pause first, then the address's
    let paused = || -> Option<Response> {
        let now = now_ms();
        match sh.with_core(|c| c.limits.addr_fails.retry_after(&acct, now)) {
            0 => address_paused(&sh, &headers, ctx.peer, "email"),
            w => Some(too_many(w)),
        }
    };
    if let Some(r) = paused() {
        return Ok(r);
    }
    let mut recs = vec![];
    let proof = match prove_owner(&cx, &user, &b, "email", &mut recs).await {
        Ok(p) => p,
        Err(r) => bail!(cx, recs, r),
    };
    if !sh.with_core(|c| session_in(&sh, &headers, &c.db, now_ms()).is_some_and(|s| uid_of(&s.user) == uid)) {
        bail!(cx, recs, not_signed_in());
    }
    if let Some(r) = paused() {
        bail!(cx, recs, r);
    }
    enum Out {
        Gone,
        InUse,
        Set(Value, bool),
    }
    // the check and the change in one lock, so nothing can take the address in between
    let out = sh.with_core(|c| {
        let now = now_ms();
        if !session_in(&sh, &headers, &c.db, now).is_some_and(|s| uid_of(&s.user) == uid) {
            return Out::Gone;
        }
        if email_taken(&c.db, &email, Some(&uid), now) {
            return Out::InUse;
        }
        let Some(u) = find_user_mut(&mut c.db, &uid) else { return Out::Gone };
        let first = !u.get("email").is_some_and(truthy);
        u["email"] = email.clone().into();
        Out::Set(u.clone(), first)
    });
    match out {
        Out::Gone => bail!(cx, recs, not_signed_in()),
        Out::InUse => {
            if proof == Proof::Passkey {
                save(&sh, ctx.key).await?; // the confirming passkey's counter and last use
            }
            recs.extend(strike(&sh, &headers, ctx.peer, "email"));
            let now = now_ms();
            sh.with_core(|c| c.limits.addr_fails.fail(&acct, now, &|_| false));
            recs.push(Rec::new("auth.email.fail").failed().user(&user).msg("email-taken"));
            bail!(cx, recs, email_in_use())
        }
        Out::Set(user, first) => {
            save(&sh, ctx.key).await?;
            recs.push(Rec::new(if first { "auth.email.set" } else { "auth.email.change" }).user(&user).msg(&format!("{} · {}", proof.name(), pw::mask_email(&email))));
            bail!(cx, recs, reply(200, obj([("ok", true.into()), ("email", email.into())])))
        }
    }
}

async fn email_remove(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let (headers, sh) = (cx.headers.clone(), cx.sh.clone());
    let Some(s) = core_session::session_of(&sh, &headers) else { return Ok(not_signed_in()) };
    let uid = uid_of(&s.user);
    let b = read(&mut ctx).await?;
    let Some(user) = sh.with_core(|c| find_user(&c.db, &uid).cloned()) else { return Ok(not_signed_in()) };
    remove_email(&cx, &user, &b).await
}

async fn reset(mut ctx: Ctx) -> Result<Response, HttpError> {
    let cx = Cx::of(&ctx);
    let (headers, sh) = (cx.headers.clone(), cx.sh.clone());
    let b = read(&mut ctx).await?;
    // The name or the e-mail, in the same fields sign-in takes them.
    let first = ["identifier", "name", "email"].iter().find_map(|f| b.get(*f).filter(|v| !v.is_null()));
    let k = name_key(&jsjson::js_slice(&text(first), 0, 300));
    let code = jsjson::js_slice(&text(b.get("code")), 0, 64);
    if k.is_empty() || code.is_empty() {
        return Ok(reply(400, obj([("error", "name and code required".into()), ("code", "missing".into())])));
    }
    // Wrong codes count against the address only: a per-name pause would let anyone who knows the
    // name keep the real code refused for the whole day it lives.
    if let Some(r) = address_paused(&sh, &headers, ctx.peer, "password") {
        return Ok(r);
    }
    let find = |db: &Value, now: f64| -> Option<Value> {
        db::users(db)
            .iter()
            .find(|u| u.get("pwReset").is_some_and(truthy) && (name_key(&js_str(u.get("name"))) == k || user_str(u, "email") == Some(&k)) && pw::reset_code_matches(&code, &u["pwReset"], now))
            .cloned()
    };
    let invalid = || reply(400, obj([("error", "that reset code is wrong or has expired".into()), ("code", "reset-invalid".into())]));
    let Some(user) = sh.with_core(|c| find(&c.db, now_ms())) else {
        let mut recs = strike(&sh, &headers, ctx.peer, "password");
        recs.push(Rec::new("auth.password.reset").failed().msg("reset-invalid"));
        // the strike's own line comes first, as in Node (strikeAddress audits before the reset line)
        bail!(cx, recs, invalid());
    };
    let uid = uid_of(&user);
    if user.get("disabled").is_some_and(truthy) {
        bail!(cx, vec![Rec::new("auth.password.reset").failed().user(&user).msg("account-disabled")], reply(403, obj([("error", "this account has been disabled".into()), ("code", "disabled".into())])));
    }
    let uname = js_str(user.get("name"));
    if let Some(p) = pw::password_problem(b.get("next").and_then(Value::as_str), &uname) {
        return Ok(policy_error(p));
    }
    if sh.with_core(|c| name_taken(&c.db, &uname, Some(&uid), now_ms())) {
        return Ok(taken());
    }
    let h = match pw::hash_password(b.get("next").and_then(Value::as_str).expect("the policy took it")).await {
        Ok(h) => h,
        Err(Busy) => return Ok(busy()),
    };
    // Single use: a second request that raced this one through the hash finds the code gone.
    enum Out {
        Invalid,
        Taken,
        Set(Value, Value),
    }
    let out = sh.with_core(|c| {
        let now = now_ms();
        if find(&c.db, now).is_none_or(|u| uid_of(&u) != uid) {
            return Out::Invalid;
        }
        if name_taken(&c.db, &uname, Some(&uid), now) {
            return Out::Taken;
        }
        set_password(c, &uid, &h, now);
        c.limits.account_fails.clear(&format!("acct:{uid}"));
        let u = find_user(&c.db, &uid).cloned().expect("just set");
        let public = public_user(&sh, &c.db, &u);
        Out::Set(u, public)
    });
    match out {
        Out::Invalid => Ok(invalid()),
        Out::Taken => Ok(taken()),
        Out::Set(user, public) => {
            save(&sh, ctx.key).await?;
            let cookies = mint(&sh).session_cookie(&user, None, now_ms());
            bail!(cx, vec![Rec::new("auth.password.reset").user(&user)], reply_with(200, obj([("user", public)]), cookies))
        }
    }
}

pub fn routes() -> &'static [Route] {
    &[
        Route { key: "POST /api/login/password", handler: |c| Box::pin(login(c)) },
        Route { key: "POST /api/register/password", handler: |c| Box::pin(register(c)) },
        Route { key: "GET /api/account/password", handler: |c| Box::pin(account_get(c)) },
        Route { key: "POST /api/account/password", handler: |c| Box::pin(account_set(c)) },
        Route { key: "DELETE /api/account/password", handler: |c| Box::pin(account_remove(c)) },
        Route { key: "POST /api/account/email", handler: |c| Box::pin(email_set(c)) },
        Route { key: "DELETE /api/account/email", handler: |c| Box::pin(email_remove(c)) },
        Route { key: "POST /api/login/password-reset", handler: |c| Box::pin(reset(c)) },
    ]
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // json! in tests
mod tests {
    use super::*;
    use serde_json::json;

    /// The right-hand sides are what `(user.sv || 0) + 1` gives in JS.
    #[test]
    fn the_session_version_counts_up_like_js() {
        assert_eq!(next_sv(None), json!(1));
        assert_eq!(next_sv(Some(&json!(0))), json!(1));
        assert_eq!(next_sv(Some(&json!(null))), json!(1));
        assert_eq!(next_sv(Some(&json!(""))), json!(1));
        assert_eq!(next_sv(Some(&json!(41))), json!(42));
        assert_eq!(next_sv(Some(&json!(1.5))), json!(2.5));
        assert_eq!(next_sv(Some(&json!(-1))), json!(0));
        assert_eq!(next_sv(Some(&json!("3"))), json!("31"), "a string stays a string, which no token version equals");
        assert_eq!(next_sv(Some(&json!(true))), json!(2));
        assert_eq!(next_sv(Some(&json!(1e300))), json!(1e300));
    }
}
