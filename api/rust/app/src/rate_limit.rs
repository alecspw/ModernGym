//! In-memory throttling (A1): line-by-line ports of `rate-limit.js` (`createBackoff`, `createWindow`,
//! `boundedMap`), server.js `limitAddress` and the dispatcher's `THROTTLED` check. Time is a
//! parameter (`now`, in ms like `Date.now()`), so the tests walk the clock instead of sleeping, and
//! one call reads the clock once. All state lives in `Core.limits`, behind the `core` lock; nothing
//! here does IO, so it is called straight from async code.
#![allow(dead_code)] // Backoff::fail, attempt, undo and clear are used by A2 (the password routes)
use std::collections::{BTreeMap, HashMap};
use std::net::{Ipv6Addr, SocketAddr};
use std::str::FromStr;

use axum::extract::Request;
use axum::http::HeaderMap;
use axum::response::Response;
use serde_json::{Map, Value};

use crate::core::Shared;
use crate::session::js_trim;

const MINUTE: f64 = 60000.0;

/// `boundedMap`: a Map that never grows past `max_keys`. Iteration order is least recently *set*
/// first (`get` does not refresh, as in JS); an entry mutated in place keeps its place until set.
struct Bounded<V> {
    max_keys: usize,
    seq: u64,
    map: HashMap<String, (u64, V)>,
    order: BTreeMap<u64, String>,
}

impl<V> Bounded<V> {
    fn new(max_keys: usize) -> Self {
        Bounded { max_keys, seq: 0, map: HashMap::new(), order: BTreeMap::new() }
    }
    fn get(&self, k: &str) -> Option<&V> {
        self.map.get(k).map(|(_, v)| v)
    }
    fn get_mut(&mut self, k: &str) -> Option<&mut V> {
        self.map.get_mut(k).map(|(_, v)| v)
    }
    fn delete(&mut self, k: &str) -> Option<V> {
        let (s, v) = self.map.remove(k)?;
        self.order.remove(&s);
        Some(v)
    }
    /// `set`: re-inserted on every touch. When full, the key with the least to lose (lowest `rank`,
    /// the least recently used among equals; 0 stops the scan) makes room, never a `keep` key.
    fn set(&mut self, k: &str, v: V, rank: &dyn Fn(&V) -> f64, keep: &dyn Fn(&str) -> bool) {
        self.delete(k);
        if self.map.len() >= self.max_keys {
            let (mut victim, mut best): (Option<String>, f64) = (None, f64::INFINITY);
            for key in self.order.values() {
                let r = rank(&self.map[key].1);
                if r < best && !keep(key) {
                    best = r;
                    victim = Some(key.clone());
                    if r <= 0.0 {
                        break;
                    }
                }
            }
            // Nothing but kept keys: the map grows past max_keys by those, which the caller bounds.
            if let Some(v) = victim {
                self.delete(&v);
            }
        }
        self.seq += 1;
        self.order.insert(self.seq, k.to_owned());
        self.map.insert(k.to_owned(), (self.seq, v));
    }
    fn keys(&self) -> Vec<String> {
        self.order.values().cloned().collect()
    }
    fn len(&self) -> usize {
        self.map.len()
    }
}

/// The `calm` snapshot of `createBackoff`: what a wave of in-flight attempts pushed past.
#[derive(Clone)]
struct Calm {
    id: u64,
    until: f64,
    last: f64,
    open: i64,
}

struct Entry {
    /// Identity (`map.get(key) !== e` in JS): a cleared, forgotten or evicted key is a new entry.
    id: u64,
    n: i64,
    until: f64,
    last: f64,
    calm: Option<Calm>,
}

pub struct Backoff {
    free: i64,
    base_ms: f64,
    max_ms: f64,
    forget_ms: f64,
    map: Bounded<Entry>,
    next_id: u64,
}

/// `attempt()`: the lock this attempt started (seconds), and what `undo` needs.
pub struct Attempt {
    pub lock: i64,
    key: String,
    entry: u64,
    calm: Option<u64>,
    open: bool,
}

fn locked(e: &Entry, now: f64) -> bool {
    e.until > now
}

impl Backoff {
    pub fn new(free: i64, base_ms: f64, max_ms: f64, forget_ms: f64, max_keys: usize) -> Backoff {
        Backoff { free, base_ms, max_ms, forget_ms, map: Bounded::new(max_keys), next_id: 0 }
    }

    fn fresh(&self, e: &Entry, now: f64) -> bool {
        now - e.last.max(e.until) <= self.forget_ms
    }

    fn put(&mut self, key: &str, e: Entry, now: f64, keep: &dyn Fn(&str) -> bool) {
        // Unlocked keys by their count, then locked ones: a flood of keys with one failure each only
        // ever pushes out its own kind.
        let rank = |e: &Entry| (if locked(e, now) { 1e9 } else { 0.0 }) + ((e.n - 1).max(0) as f64);
        self.map.set(key, e, &rank, keep);
    }

    /// `bump`: returns (entry id, calm snapshot id, lock in seconds).
    fn bump(&mut self, key: &str, real: bool, now: f64, keep: &dyn Fn(&str) -> bool) -> (u64, Option<u64>, i64) {
        let prev = self.map.delete(key);
        let mut e = match prev {
            Some(p) if self.fresh(&p, now) => p,
            _ => {
                self.next_id += 1;
                Entry { id: self.next_id, n: 0, until: 0.0, last: 0.0, calm: None }
            }
        };
        let (was_until, was_last) = (e.until, e.last);
        let was_locked = was_until > now;
        e.n += 1;
        e.last = now;
        let (mut lock, mut snap) = (0.0, None);
        if e.n > self.free {
            if real {
                e.calm = None;
            } else if e.calm.is_none() || !was_locked {
                self.next_id += 1;
                e.calm = Some(Calm { id: self.next_id, until: was_until, last: was_last, open: 1 });
            } else if let Some(c) = e.calm.as_mut() {
                c.open += 1;
            }
            if !real {
                snap = e.calm.as_ref().map(|c| c.id);
            }
            lock = self.max_ms.min(self.base_ms * 2f64.powi((e.n - self.free - 1).min(30) as i32));
            e.until = e.last + lock;
        } else {
            e.calm = None;
        }
        let id = e.id;
        self.put(key, e, now, keep);
        (id, snap, (lock / 1000.0).ceil() as i64)
    }

    /// Seconds the key still has to wait, 0 when it may try.
    pub fn retry_after(&self, key: &str, now: f64) -> i64 {
        match self.map.get(key) {
            Some(e) if locked(e, now) => ((e.until - now) / 1000.0).ceil() as i64,
            _ => 0,
        }
    }

    /// One more failure. Returns the lock in seconds this failure caused, 0 for none.
    pub fn fail(&mut self, key: &str, now: f64, keep: &dyn Fn(&str) -> bool) -> i64 {
        self.bump(key, true, now, keep).2
    }

    /// An attempt whose answer is not known yet, counted as a failure from the moment it starts.
    pub fn attempt(&mut self, key: &str, now: f64, keep: &dyn Fn(&str) -> bool) -> Attempt {
        let (entry, calm, lock) = self.bump(key, false, now, keep);
        Attempt { lock, key: key.to_owned(), entry, calm, open: true }
    }

    /// Takes the attempt back once it turns out not to have been a failure after all.
    pub fn undo(&mut self, a: &mut Attempt, now: f64) {
        if !a.open {
            return;
        }
        a.open = false;
        let free = self.free;
        // Cleared, forgotten or evicted since: nothing of this attempt is left to take back.
        let Some(e) = self.map.get_mut(&a.key).filter(|e| e.id == a.entry) else { return };
        e.n -= 1;
        let same_calm = a.calm.is_some() && e.calm.as_ref().map(|c| c.id) == a.calm;
        if same_calm && let Some(c) = e.calm.as_mut() {
            c.open -= 1;
        }
        // Back at or under `free` lifts the pause; `last` is only restored once every attempt in
        // the wave that advanced it has been taken back.
        let wave_cleared = same_calm && e.calm.as_ref().is_some_and(|c| c.open == 0);
        if let Some(c) = e.calm.clone()
            && (e.n <= free || wave_cleared)
        {
            e.until = c.until;
            if wave_cleared {
                e.last = c.last;
                e.calm = None;
            }
        }
        if e.n <= 0 && !locked(e, now) {
            self.map.delete(&a.key);
        }
    }

    /// A success: the key starts over.
    pub fn clear(&mut self, key: &str) {
        self.map.delete(key);
    }

    pub fn sweep(&mut self, now: f64) {
        for k in self.map.keys() {
            if let Some(e) = self.map.get(&k)
                && !locked(e, now)
                && !self.fresh(e, now)
            {
                self.map.delete(&k);
            }
        }
    }

    #[cfg(test)]
    fn size(&self) -> usize {
        self.map.len()
    }
}

struct Slot {
    start: f64,
    count: i64,
}

pub struct Window {
    max: i64,
    window_ms: f64,
    map: Bounded<Slot>,
}

impl Window {
    pub fn new(max: i64, window_ms: f64, max_keys: usize) -> Window {
        Window { max, window_ms, map: Bounded::new(max_keys) }
    }

    /// Counts this request. Returns 0 when it is within budget, else seconds to wait.
    pub fn take(&mut self, key: &str, now: f64) -> i64 {
        let mut e = match self.map.delete(key) {
            Some(e) if now - e.start < self.window_ms => e,
            _ => Slot { start: now, count: 0 },
        };
        e.count += 1;
        let wait = if e.count > self.max { (((e.start + self.window_ms - now) / 1000.0).ceil() as i64).max(1) } else { 0 };
        let (max, window_ms) = (self.max, self.window_ms);
        self.map.set(key, e, &|e: &Slot| if e.count > max && now - e.start < window_ms { 1.0 } else { 0.0 }, &|_| false);
        wait
    }

    pub fn sweep(&mut self, now: f64) {
        for k in self.map.keys() {
            if self.map.get(&k).is_some_and(|e| now - e.start >= self.window_ms) {
                self.map.delete(&k);
            }
        }
    }
}

/// The limiter state of the server (`Core.limits`): server.js AUTH_BURST, ADDR_FAILS and (A2)
/// ACCOUNT_FAILS; later WPs add their own windows.
pub struct Mem {
    pub auth_burst: Window,
    pub addr_fails: Backoff,
    /// Wrong passwords per account (`acct:<id>`, or `id:<fold>` for a name nobody holds): 5 free, then
    /// 1 min doubling to 1 h, forgotten after a day. Its `keep` rule (an account with a password is
    /// never evicted) needs the db, so callers pass it per call (`keep_account`).
    pub account_fails: Backoff,
    last_sweep: f64,
}

impl Default for Mem {
    fn default() -> Mem {
        Mem {
            auth_burst: Window::new(60, MINUTE, 10000),
            addr_fails: Backoff::new(20, 30000.0, 15.0 * MINUTE, 3_600_000.0, 10000),
            account_fails: Backoff::new(5, MINUTE, 60.0 * MINUTE, 24.0 * 60.0 * MINUTE, 10000),
            last_sweep: 0.0,
        }
    }
}

impl Mem {
    /// Node sweeps every limiter once a minute on a timer; here the first request after a minute
    /// does it. shortcut: an idle server keeps its (bounded) maps until the next request.
    fn sweep_if_due(&mut self, now: f64) {
        if now - self.last_sweep >= MINUTE {
            self.last_sweep = now;
            self.auth_burst.sweep(now);
            self.addr_fails.sweep(now);
            self.account_fails.sweep(now);
        }
    }
}

/// ACCOUNT_FAILS `keep`: `k.startsWith('acct:') && hasPassword(db.users.find(u => u.id === k.slice(5)))`.
/// At most one key per profile with a password, so what it keeps cannot grow without bound.
pub fn keep_account(db: &Value, k: &str) -> bool {
    k.strip_prefix("acct:").and_then(|id| crate::db::find_user(db, id)).is_some_and(crate::password::has_password)
}

pub fn now_ms() -> f64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0)
}

/// Route -> the kind of failure it can count (server.js `THROTTLED`). Every route listed here also
/// spends the burst budget; `None` spends only that.
const THROTTLED: &[(&str, Option<&str>)] = &[
    ("POST /api/login/password", Some("password")),
    ("POST /api/login/password-reset", Some("password")),
    ("POST /api/register/password", Some("signup")),
    ("POST /api/account/password", Some("password")),
    ("DELETE /api/account/password", None),
    ("POST /api/account/email", Some("email")),
    ("DELETE /api/account/email", None),
    ("POST /api/device-link/options", Some("link")),
    ("POST /api/device-link/verify", Some("link")),
    ("POST /api/account/passkeys/options", None),
    ("POST /api/account/device-link", None),
    ("POST /api/pair/create", None),
    ("POST /api/watch/redeem", Some("watch")),
    ("POST /api/watch/pair", None),
    ("DELETE /api/account/passkeys", None),
    ("POST /api/account/delete", None),
];

/// server.js `tooMany`.
pub fn too_many(secs: i64) -> Response {
    let mut o = Map::new();
    o.insert("error".into(), "too many attempts, try again later".into());
    o.insert("code".into(), "locked".into());
    o.insert("retryAfter".into(), secs.into());
    let mut r = crate::body::json(429, &Value::Object(o));
    r.headers_mut().insert("retry-after", secs.to_string().parse().expect("digits"));
    r
}

/// The route throttles (`THROTTLED`, `AUTH_BURST`): `Some(answer)` refuses the request. After the
/// origin check, so a forged request spends nobody's budget.
pub fn throttle(sh: &Shared, req: &Request, key: &str, peer: SocketAddr) -> Option<Response> {
    let (_, kind) = THROTTLED.iter().find(|(k, _)| *k == key)?;
    let addr = limit_address(req.headers(), peer, trust_proxy());
    let now = now_ms();
    let wait = sh.with_core(|c| {
        let m = &mut c.limits;
        m.sweep_if_due(now);
        // `a || b`: the burst is always counted, the pause only asked when the burst was fine
        match m.auth_burst.take(&addr, now) {
            0 => kind.map_or(0, |k| m.addr_fails.retry_after(&format!("{k}|{addr}"), now)),
            w => w,
        }
    });
    (wait > 0).then(|| too_many(wait))
}

/// server.js `TRUST_PROXY`: `/^(1|true|yes|on)$/i`, read once.
pub fn trust_proxy() -> bool {
    static T: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *T.get_or_init(|| std::env::var("TRUST_PROXY").is_ok_and(|v| ["1", "true", "yes", "on"].iter().any(|t| v.eq_ignore_ascii_case(t))))
}

/// Node joins repeated headers with ", " (the ones it does not drop), and reads bytes as latin1.
pub fn header(h: &HeaderMap, name: &str) -> String {
    h.get_all(name).iter().map(|v| v.as_bytes().iter().map(|&b| b as char).collect::<String>()).collect::<Vec<_>>().join(", ")
}

/// `net.isIPv6` for the textual forms `ipv6Groups` is given, then its eight 16-bit groups. Anything
/// Node's `isIPv6` refuses is `None`. A zone id (`%eth0`) is accepted and dropped, as in JS.
pub fn ipv6_groups(v: &str) -> Option<[u16; 8]> {
    let (addr, zone) = match v.find('%') {
        Some(i) => (&v[..i], Some(&v[i + 1..])),
        None => (v, None),
    };
    // Node's regex: `(?:%[0-9a-zA-Z-.:]{1,})?$`
    if zone.is_some_and(|z| z.is_empty() || !z.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'.' | b':'))) {
        return None;
    }
    // the segment classes of Node's regex are ASCII-only; Rust's parser is too
    if !addr.is_ascii() || addr.bytes().any(|c| !(c.is_ascii_hexdigit() || c == b':' || c == b'.')) {
        return None;
    }
    Some(Ipv6Addr::from_str(addr).ok()?.segments())
}

/// `/^\d{1,3}(\.\d{1,3}){3}$/`
fn dotted(s: &str) -> bool {
    let p: Vec<&str> = s.split('.').collect();
    p.len() == 4 && p.iter().all(|x| (1..=3).contains(&x.len()) && x.bytes().all(|c| c.is_ascii_digit()))
}

/// server.js `limitAddress`: the address the throttle counts against. A header is believed only
/// when TRUST_PROXY says the API sits behind a proxy that sets it; X-Forwarded-For is read from the
/// right. An IPv6 client is counted by its /64.
pub fn limit_address(h: &HeaderMap, peer: SocketAddr, trust: bool) -> String {
    let sock = peer.ip().to_string();
    let mut raw = sock.clone();
    if trust {
        let xff_all = header(h, "x-forwarded-for");
        let xff: Vec<&str> = xff_all.split(',').map(js_trim).filter(|s| !s.is_empty()).collect();
        let cf = js_trim(&header(h, "cf-connecting-ip")).to_owned();
        raw = if !cf.is_empty() {
            cf
        } else if let Some(last) = xff.last() {
            (*last).to_owned()
        } else {
            let real = js_trim(&header(h, "x-real-ip")).to_owned();
            if real.is_empty() { sock } else { real }
        };
    }
    // replace(/^\[|\]$/g, '')
    let raw = raw.strip_prefix('[').unwrap_or(&raw);
    let raw = raw.strip_suffix(']').unwrap_or(raw);
    if let Some(g) = ipv6_groups(&raw.to_lowercase()) {
        if g[..5].iter().all(|x| *x == 0) && g[5] == 0xffff {
            return format!("{}.{}.{}.{}", g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255);
        }
        return format!("{:x}:{:x}:{:x}:{:x}::/64", g[0], g[1], g[2], g[3]);
    }
    if dotted(raw) { raw.to_owned() } else { "unknown".to_owned() }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NO_KEEP: &dyn Fn(&str) -> bool = &|_| false;

    #[test]
    fn backoff_free_then_doubles_to_the_cap_and_clears() {
        let mut b = Backoff::new(2, 1000.0, 4000.0, 60_000.0, 100);
        let t = 1000.0;
        assert_eq!((b.fail("k", t, NO_KEEP), b.fail("k", t, NO_KEEP)), (0, 0));
        assert_eq!(b.fail("k", t, NO_KEEP), 1);
        assert_eq!(b.retry_after("k", t), 1);
        assert_eq!(b.retry_after("k", t + 1000.0), 0);
        assert_eq!(b.fail("k", t + 1000.0, NO_KEEP), 2);
        assert_eq!(b.fail("k", t + 3000.0, NO_KEEP), 4);
        assert_eq!(b.fail("k", t + 7000.0, NO_KEEP), 4, "capped");
        assert_eq!(b.retry_after("k", t + 7000.0), 4);
        b.clear("k");
        assert_eq!(b.retry_after("k", t + 7000.0), 0);
    }

    #[test]
    fn backoff_forgets_after_forget_ms() {
        let mut b = Backoff::new(1, 1000.0, 4000.0, 5000.0, 100);
        b.fail("k", 0.0, NO_KEEP);
        assert_eq!(b.fail("k", 0.0, NO_KEEP), 1);
        // last failure at 0, lock until 1000: forgotten once 5000 ms have passed since that
        assert_eq!(b.fail("k", 7000.0, NO_KEEP), 0, "a fresh start: the first failure is free again");
        b.sweep(100_000.0);
        assert_eq!(b.size(), 0);
    }

    #[test]
    fn attempts_count_at_once_and_undo_lifts_the_pause() {
        let mut b = Backoff::new(2, 1000.0, 60_000.0, 60_000.0, 100);
        let mut a: Vec<Attempt> = (0..5).map(|_| b.attempt("k", 0.0, NO_KEEP)).collect();
        assert_eq!(a.iter().map(|x| x.lock).collect::<Vec<_>>(), vec![0, 0, 1, 2, 4]);
        assert_eq!(b.retry_after("k", 0.0), 4);
        for x in a.iter_mut() {
            b.undo(x, 0.0);
            b.undo(x, 0.0); // a second undo is a no-op
        }
        assert_eq!(b.retry_after("k", 0.0), 0);
        assert_eq!(b.size(), 0, "nothing of the wave is left");
    }

    #[test]
    fn undo_after_a_clear_touches_nothing() {
        let mut b = Backoff::new(0, 1000.0, 60_000.0, 60_000.0, 100);
        let mut a = b.attempt("k", 0.0, NO_KEEP);
        b.clear("k");
        let _other = b.attempt("k", 0.0, NO_KEEP);
        b.undo(&mut a, 0.0);
        assert!(b.retry_after("k", 0.0) > 0, "the newer entry is not the old attempt's to undo");
    }

    #[test]
    fn a_full_map_evicts_the_key_with_least_to_lose_and_never_a_kept_one() {
        let mut b = Backoff::new(100, 1000.0, 60_000.0, 60_000.0, 3);
        b.fail("a", 0.0, NO_KEEP); // n=1, rank 0, oldest
        for _ in 0..3 {
            b.fail("b", 0.0, NO_KEEP); // n=3
        }
        b.fail("c", 0.0, NO_KEEP);
        b.fail("d", 0.0, NO_KEEP); // evicts "a" (rank 0, the first scanned)
        assert_eq!(b.size(), 3);
        assert!(b.map.get("a").is_none() && b.map.get("b").is_some());
        let keep_b: &dyn Fn(&str) -> bool = &|k| k == "b" || k == "c";
        b.fail("e", 0.0, keep_b); // victim among unkept: "d" (rank 0 < b's 2 anyway)
        assert!(b.map.get("b").is_some() && b.map.get("c").is_some());
    }

    #[test]
    fn window_counts_then_refuses_with_the_seconds_left() {
        let mut w = Window::new(3, 60_000.0, 100);
        assert_eq!([0, 1, 2].map(|_| w.take("a", 1000.0)), [0, 0, 0]);
        assert_eq!(w.take("a", 1000.0), 60);
        assert_eq!(w.take("a", 30_500.0), 31, "ceil of 30.5");
        assert_eq!(w.take("a", 60_999.0), 1, "never below 1");
        assert_eq!(w.take("a", 61_000.0), 0, "a new window");
        assert_eq!(w.take("b", 1000.0), 0, "keys are separate");
    }

    #[test]
    fn window_sweep_drops_expired_and_eviction_prefers_unexhausted() {
        let mut w = Window::new(1, 1000.0, 2);
        w.take("x", 0.0);
        w.take("x", 0.0); // over budget: rank 1
        w.take("y", 0.0); // rank 0
        w.take("z", 0.0); // full: evicts y (rank 0), not the exhausted x
        assert!(w.map.get("x").is_some() && w.map.get("y").is_none());
        w.sweep(1000.0);
        assert_eq!(w.map.len(), 0);
    }

    fn addr(headers: &[(&str, &str)], peer: &str, trust: bool) -> String {
        let mut h = HeaderMap::new();
        for (k, v) in headers {
            h.append(axum::http::HeaderName::from_bytes(k.as_bytes()).unwrap(), v.parse().unwrap());
        }
        limit_address(&h, format!("{peer}:1234").parse().unwrap_or_else(|_| format!("[{peer}]:1234").parse().unwrap()), trust)
    }

    #[test]
    fn limit_address_reads_headers_only_when_trusted_and_counts_v6_by_the_64() {
        assert_eq!(addr(&[("x-forwarded-for", "1.2.3.4")], "10.0.0.1", false), "10.0.0.1");
        assert_eq!(addr(&[("x-forwarded-for", "9.9.9.9, 1.2.3.4")], "10.0.0.1", true), "1.2.3.4", "from the right");
        assert_eq!(addr(&[("x-forwarded-for", "9.9.9.9"), ("cf-connecting-ip", " 5.6.7.8 ")], "10.0.0.1", true), "5.6.7.8");
        assert_eq!(addr(&[("x-real-ip", "2001:DB8:0:1:ffff::1")], "10.0.0.1", true), "2001:db8:0:1::/64");
        assert_eq!(addr(&[("x-forwarded-for", "[::ffff:1.2.3.4]")], "10.0.0.1", true), "1.2.3.4");
        assert_eq!(addr(&[("x-forwarded-for", "nonsense")], "10.0.0.1", true), "unknown");
        assert_eq!(addr(&[], "::1", true), "0:0:0:0::/64");
        assert_eq!(addr(&[], "::ffff:7.7.7.7", false), "7.7.7.7");
        assert_eq!(addr(&[("x-forwarded-for", "1.2.3.4,")], "10.0.0.1", true), "1.2.3.4");
        assert_eq!(addr(&[("x-forwarded-for", "999.1.1.1")], "10.0.0.1", true), "999.1.1.1", "the same loose shape test as Node");
    }

    /// The corpus and the answers come from the real server.js `limitAddress` (rust/tools/gen-limit-address.mjs):
    /// cf-connecting-ip, x-forwarded-for and x-real-ip alone and together, repeated header lines included.
    #[test]
    fn limit_address_matches_node_on_the_fixture() {
        let fx = jsjson::parse(include_str!("../../tools/limit-address.json").as_bytes(), 64).expect("fixture");
        let rows = fx.as_array().expect("rows");
        assert!(rows.len() > 5000, "{}", rows.len());
        for r in rows {
            let mut h = HeaderMap::new();
            for (name, lines) in r["headers"].as_object().unwrap() {
                for l in lines.as_array().unwrap() {
                    let bytes: Vec<u8> = l.as_str().unwrap().chars().map(|c| c as u8).collect();
                    h.append(axum::http::HeaderName::from_bytes(name.as_bytes()).unwrap(), axum::http::HeaderValue::from_bytes(&bytes).unwrap());
                }
            }
            assert_eq!(limit_address(&h, "10.0.0.1:1".parse().unwrap(), true), r["want"].as_str().unwrap(), "{:?}", r["headers"]);
        }
    }
}
