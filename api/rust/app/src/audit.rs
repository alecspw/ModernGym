//! audit.log: server.js `audit`, `compactAudit`, `clientIp` and the `AUDIT_*` settings. One JSON
//! line per event, appended with no fsync (as `appendFileSync`); retention is a cap (age first,
//! then the newest `AUDIT_MAX`), applied at boot, hourly, and once the file passes 1.25 times the cap.
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use axum::http::HeaderMap;
use serde_json::{Map, Value};

use crate::core::{Shared, lock};
use crate::durable;
use crate::session::js_trim;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum IpMode {
    Off,
    Net,
    Full,
}

#[derive(Clone, Debug)]
pub struct Settings {
    pub on: bool,
    /// `AUDIT_MAX`: 0 = no count cap. A float, as in JS (`10.5` is legal).
    pub max: f64,
    /// `AUDIT_DAYS`: 0 = no age cap.
    pub days: f64,
    pub ip: IpMode,
}

/// `+s` for a string: JS `Number(s)`.
fn js_number(s: &str) -> f64 {
    let t = js_trim(s);
    if t.is_empty() {
        return 0.0;
    }
    let radix = |p: &str, r: u32| t.get(..2).filter(|h| h.eq_ignore_ascii_case(p)).map(|_| u64::from_str_radix(&t[2..], r).map_or(f64::NAN, |v| v as f64));
    if let Some(v) = radix("0x", 16).or_else(|| radix("0o", 8)).or_else(|| radix("0b", 2)) {
        return v;
    }
    match t {
        "Infinity" | "+Infinity" => f64::INFINITY,
        "-Infinity" => f64::NEG_INFINITY,
        _ if t.bytes().all(|c| c.is_ascii_digit() || matches!(c, b'.' | b'e' | b'E' | b'+' | b'-')) => t.parse().unwrap_or(f64::NAN),
        _ => f64::NAN,
    }
}

impl Settings {
    pub fn from_env() -> Settings {
        let var = |k: &str| std::env::var(k).unwrap_or_default();
        // `Math.max(0, +(process.env.X || dflt) || 0)`
        let cap = |k: &str, dflt: f64| {
            let v = var(k);
            let n = if v.is_empty() { dflt } else { js_number(&v) };
            if n.is_nan() { 0.0 } else { n.max(0.0) }
        };
        let (ip, a) = (var("AUDIT_IP"), var("AUDIT_LOG"));
        Settings {
            on: !["0", "false", "no", "off"].iter().any(|t| a.eq_ignore_ascii_case(t)),
            max: cap("AUDIT_MAX", 5000.0),
            days: cap("AUDIT_DAYS", 90.0),
            ip: if ip.eq_ignore_ascii_case("full") {
                IpMode::Full
            } else if ["1", "true", "yes", "on", "net"].iter().any(|t| ip.eq_ignore_ascii_case(t)) {
                IpMode::Net
            } else {
                IpMode::Off
            },
        }
    }
}

/// Node joins repeated headers with ", ", and `String(undefined || '')` is empty. Bytes read as
/// latin1, as Node does.
fn header(h: &HeaderMap, name: &str) -> String {
    h.get_all(name).iter().map(|v| v.as_bytes().iter().map(|&b| b as char).collect::<String>()).collect::<Vec<_>>().join(", ")
}

/// server.js `clientIp`: the caller as the audit log may name it, `None` when off or not an address.
pub fn client_ip(mode: IpMode, h: &HeaderMap, peer: SocketAddr) -> Option<String> {
    if mode == IpMode::Off {
        return None;
    }
    let first = |s: String| js_trim(&s).to_owned();
    let mut raw = first(header(h, "cf-connecting-ip"));
    if raw.is_empty() {
        raw = first(header(h, "x-forwarded-for").split(',').next().unwrap_or("").to_owned());
    }
    if raw.is_empty() {
        raw = first(header(h, "x-real-ip"));
    }
    if raw.is_empty() {
        let p = peer.ip().to_string();
        raw = js_trim(p.strip_prefix("::ffff:").unwrap_or(&p)).to_owned();
    }
    let raw = raw.strip_prefix('[').unwrap_or(&raw);
    let raw = raw.strip_suffix(']').unwrap_or(raw);
    let ip: String = raw.chars().take(45).collect(); // latin1 or ASCII here: one unit each
    if !(3..=45).contains(&ip.len()) || !ip.bytes().all(|c| c.is_ascii_hexdigit() || c == b':' || c == b'.') {
        return None;
    }
    if mode == IpMode::Full {
        return Some(ip);
    }
    let parts: Vec<&str> = ip.split('.').collect();
    if parts.len() == 4 && parts.iter().all(|p| (1..=3).contains(&p.len()) && p.bytes().all(|c| c.is_ascii_digit())) {
        return Some(format!("{}.0/24", parts[..3].join(".")));
    }
    let g: Vec<&str> = ip.split(':').filter(|s| !s.is_empty()).take(3).collect();
    (!g.is_empty()).then(|| format!("{}::/48", g.join(":")))
}

/// What `audit(req, ev, fields)` is given. `user` wins over `uid`/`name`.
#[derive(Default)]
pub struct Event<'a> {
    pub ev: &'a str,
    /// `f.ok !== false`
    pub fail: bool,
    pub user: Option<(&'a str, &'a str)>,
    pub uid: Option<&'a str>,
    pub name: Option<&'a str>,
    pub target: Option<(&'a str, &'a str)>,
    pub msg: Option<&'a str>,
    pub act: Option<&'a str>,
}

struct State {
    /// Never reset, not even by a clear: a wiped log leaves a visible id gap.
    seq: u64,
    count: f64,
}

pub struct Audit {
    pub cfg: Settings,
    file: PathBuf,
    st: Mutex<State>,
}

/// Boot: prune and seed the counters now, and prune again every hour (as `setInterval(compactAudit)`).
pub fn boot(sh: &Arc<Shared>) {
    if !sh.audit.cfg.on {
        return;
    }
    sh.audit.compact();
    let sh = sh.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(3600)).await;
            let sh = sh.clone();
            let _ = tokio::task::spawn_blocking(move || sh.audit.compact()).await;
        }
    });
}

fn slice(s: &str, n: usize) -> Value {
    Value::String(jsjson::js_slice(s, 0, n))
}

impl Audit {
    pub fn new(data: &Path, cfg: Settings) -> Audit {
        Audit { cfg, file: data.join("audit.log"), st: Mutex::new(State { seq: 0, count: 0.0 }) }
    }

    fn lines(&self) -> Vec<Value> {
        let Ok(bytes) = std::fs::read(&self.file) else { return vec![] };
        let text = String::from_utf8_lossy(&bytes);
        text.split('\n')
            .filter(|l| !l.is_empty())
            .filter_map(|l| jsjson::parse(l.as_bytes(), 100).ok())
            .filter(|r| r.get("id").is_some_and(crate::db_mirror::truthy) && r.get("ev").is_some_and(crate::db_mirror::truthy))
            .collect()
    }

    /// Age first, then the newest `max` of what is left.
    fn keep(&self, rows: Vec<Value>) -> Vec<Value> {
        let mut out = rows;
        if self.cfg.days != 0.0 {
            let cut = now_ms() as f64 - self.cfg.days * 86_400_000.0;
            out.retain(|r| ts_number(r.get("ts")) >= cut);
        }
        if self.cfg.max != 0.0 && out.len() as f64 > self.cfg.max {
            // slice(len - max): a fractional start truncates toward zero
            let start = ((out.len() as f64 - self.cfg.max).trunc() as usize).min(out.len());
            out.drain(..start);
        }
        out
    }

    pub fn compact(&self) {
        let mut st = lock(&self.st);
        self.compact_locked(&mut st);
    }

    fn compact_locked(&self, st: &mut State) {
        let rows = self.lines();
        for r in &rows {
            let id = match r.get("id") {
                Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
                Some(Value::String(s)) => js_number(s),
                _ => f64::NAN,
            };
            if id > st.seq as f64 {
                st.seq = id as u64;
            }
        }
        let before = rows.len();
        let keep = self.keep(rows);
        st.count = keep.len() as f64;
        if keep.len() == before {
            return;
        }
        let mut text: Vec<u8> = keep.iter().map(jsjson::to_compact).collect::<Vec<_>>().join(&b'\n');
        if !keep.is_empty() {
            text.push(b'\n');
        }
        if let Err(e) = durable::write(&self.file, &text, Some(0o600)) {
            eprintln!("audit compact failed {e}");
        }
    }

    /// Never fails: a log that cannot be written must not break signing in. `ip` comes from `client_ip`.
    /// It does file I/O under the audit lock (a leaf lock, 12.7.2): call it from a `spawn_blocking`
    /// task, and never inside `with_core` or `mutate`.
    pub fn record(&self, e: &Event, ip: Option<String>) {
        if !self.cfg.on {
            return;
        }
        // everything but `id` and `ts` is made before the lock is taken
        let mut rest = Map::new();
        rest.insert("ev".into(), e.ev.into());
        rest.insert("ok".into(), Value::Bool(!e.fail));
        if let Some((id, name)) = e.user {
            rest.insert("uid".into(), id.into());
            rest.insert("name".into(), slice(name, 40));
        } else {
            if let Some(u) = e.uid.filter(|s| !s.is_empty()) {
                rest.insert("uid".into(), u.into());
            }
            if let Some(n) = e.name.filter(|s| !s.is_empty()) {
                rest.insert("name".into(), slice(n, 40));
            }
        }
        if let Some((id, name)) = e.target {
            rest.insert("tgt".into(), id.into());
            rest.insert("tname".into(), slice(name, 40));
        }
        if let Some(m) = e.msg.filter(|s| !s.is_empty()) {
            rest.insert("msg".into(), slice(m, 120));
        }
        if let Some(a) = e.act.filter(|s| !s.is_empty()) {
            rest.insert("act".into(), slice(a, 40));
        }
        if let Some(ip) = ip {
            rest.insert("ip".into(), ip.into());
        }
        let mut st = lock(&self.st);
        st.seq = st.seq.saturating_add(1);
        let mut rec = Map::new();
        rec.insert("id".into(), st.seq.into());
        rec.insert("ts".into(), now_ms().into());
        rec.extend(rest);
        let mut line = jsjson::to_compact(&Value::Object(rec));
        line.push(b'\n');
        if let Err(e) = durable::append_line(&self.file, &line, 0o600) {
            eprintln!("audit write failed {e}");
            return;
        }
        // Amortized: a 5000-event cap rewrites the file once per ~1250 events.
        st.count += 1.0;
        if self.cfg.max != 0.0 && st.count > self.cfg.max * 1.25 {
            self.compact_locked(&mut st);
        }
    }
}

/// `r.ts` as `r.ts >= cut` reads it: Number(), so a string ts counts, null is 0 and a missing one is NaN.
/// shortcut: an array or object ts is NaN (JS would stringify it first); no code writes one.
fn ts_number(v: Option<&Value>) -> f64 {
    match v {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => js_number(s),
        Some(Value::Null) => 0.0,
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        _ => f64::NAN,
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // tests read the files they made
mod tests {
    use super::*;
    use crate::durable::test_util::scratch;

    fn cfg(max: f64, days: f64, ip: IpMode) -> Settings {
        Settings { on: true, max, days, ip }
    }
    fn headers(pairs: &[(&str, &str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (k, v) in pairs {
            h.append(axum::http::HeaderName::from_bytes(k.as_bytes()).unwrap(), v.parse().unwrap());
        }
        h
    }
    const PEER: &str = "10.9.8.7:1234";

    #[test]
    fn a_record_has_node_s_fields_in_node_s_order() {
        let d = scratch("audit-rec");
        let a = Audit::new(&d, cfg(0.0, 0.0, IpMode::Off));
        a.record(&Event { ev: "login", user: Some(("u1", "Anna")), ..Default::default() }, None);
        a.record(&Event { ev: "admin.denied", fail: true, uid: Some("u2"), name: Some(&"n".repeat(50)), target: Some(("u3", "T")), msg: Some("m"), act: Some("email"), ..Default::default() }, Some("1.2.3.0/24".into()));
        let text = std::fs::read_to_string(d.join("audit.log")).unwrap();
        let lines: Vec<&str> = text.lines().collect();
        assert!(lines[0].starts_with(r#"{"id":1,"ts":"#) && lines[0].ends_with(r#","ev":"login","ok":true,"uid":"u1","name":"Anna"}"#), "{}", lines[0]);
        assert!(lines[1].contains(&format!(r#""ev":"admin.denied","ok":false,"uid":"u2","name":"{}","tgt":"u3","tname":"T","msg":"m","act":"email","ip":"1.2.3.0/24"}}"#, "n".repeat(40))), "{}", lines[1]);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn retention_drops_by_age_then_keeps_the_newest_and_the_ids_never_go_back() {
        let d = scratch("audit-keep");
        let now = now_ms();
        let row = |id: u64, ts: u64| format!("{{\"id\":{id},\"ts\":{ts},\"ev\":\"e\",\"ok\":true}}\n");
        let old = now - 10 * 86_400_000;
        std::fs::write(d.join("audit.log"), [row(1, old), row(2, now), row(3, now), row(4, now), "torn".into(), "{\"ev\":\"x\"}\n".into()].concat()).unwrap();
        let a = Audit::new(&d, cfg(2.0, 5.0, IpMode::Off));
        a.compact();
        let text = std::fs::read_to_string(d.join("audit.log")).unwrap();
        assert_eq!(text, [row(3, now), row(4, now)].concat());
        a.record(&Event { ev: "next", ..Default::default() }, None);
        assert!(std::fs::read_to_string(d.join("audit.log")).unwrap().contains("\"id\":5,"));
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn the_file_is_trimmed_once_it_passes_one_and_a_quarter_times_the_cap() {
        let d = scratch("audit-amort");
        let a = Audit::new(&d, cfg(4.0, 0.0, IpMode::Off));
        for _ in 0..5 {
            a.record(&Event { ev: "e", ..Default::default() }, None);
        }
        assert_eq!(std::fs::read_to_string(d.join("audit.log")).unwrap().lines().count(), 5, "5 is not above 4 * 1.25");
        a.record(&Event { ev: "e", ..Default::default() }, None);
        let text = std::fs::read_to_string(d.join("audit.log")).unwrap();
        assert_eq!(text.lines().count(), 4);
        assert!(text.starts_with("{\"id\":3,"));
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn the_client_address_is_chosen_and_masked_like_server_js() {
        let p: SocketAddr = PEER.parse().unwrap();
        let ip = |mode, h: &[(&str, &str)]| client_ip(mode, &headers(h), p);
        assert_eq!(ip(IpMode::Off, &[("cf-connecting-ip", "1.2.3.4")]), None);
        assert_eq!(ip(IpMode::Net, &[("cf-connecting-ip", "1.2.3.4"), ("x-forwarded-for", "5.6.7.8")]).as_deref(), Some("1.2.3.0/24"));
        assert_eq!(ip(IpMode::Full, &[("x-forwarded-for", " 5.6.7.8 , 9.9.9.9")]).as_deref(), Some("5.6.7.8"));
        assert_eq!(ip(IpMode::Full, &[("x-real-ip", "[2001:db8::1]")]).as_deref(), Some("2001:db8::1"));
        assert_eq!(ip(IpMode::Net, &[("x-real-ip", "2001:db8:aa:bb::1")]).as_deref(), Some("2001:db8:aa::/48"));
        assert_eq!(ip(IpMode::Net, &[]).as_deref(), Some("10.9.8.0/24"));
        assert_eq!(ip(IpMode::Full, &[("x-real-ip", "not an ip")]), None);
        assert_eq!(client_ip(IpMode::Full, &headers(&[]), "[::ffff:1.2.3.4]:1".parse().unwrap()).as_deref(), Some("1.2.3.4"));
        assert_eq!(ip(IpMode::Net, &[("x-forwarded-for", "::")]), None, "no groups left");
    }

    #[test]
    fn a_raw_marker_at_either_end_of_a_name_does_not_panic() {
        let d = scratch("audit-mark");
        let a = Audit::new(&d, cfg(0.0, 0.0, IpMode::Off));
        let (end, start) = (format!("{}\u{FDD0}", "n".repeat(39)), format!("\u{FDD0}{}", "n".repeat(60)));
        a.record(&Event { ev: "e", name: Some(&end), msg: Some(&start), ..Default::default() }, None);
        a.record(&Event { ev: "e", name: Some("\u{FDD0}"), ..Default::default() }, None);
        assert_eq!(std::fs::read_to_string(d.join("audit.log")).unwrap().lines().count(), 2);
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn a_string_ts_counts_like_node_and_a_missing_one_does_not() {
        let d = scratch("audit-ts");
        let now = now_ms();
        let row = |ts: &str| format!("{{\"id\":1,\"ts\":{ts},\"ev\":\"e\"}}\n");
        std::fs::write(d.join("audit.log"), [row(&format!("\"{now}\"")), row("null"), "{\"id\":2,\"ev\":\"e\"}\n".into()].concat()).unwrap();
        let a = Audit::new(&d, cfg(0.0, 5.0, IpMode::Off));
        a.compact();
        assert_eq!(std::fs::read_to_string(d.join("audit.log")).unwrap(), row(&format!("\"{now}\"")), "null is 0 (old), a missing ts is NaN (dropped)");
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn numbers_read_like_js() {
        assert_eq!(js_number(" 12 "), 12.0);
        assert_eq!(js_number("0x10"), 16.0);
        assert_eq!(js_number("1e3"), 1000.0);
        assert!(js_number("abc").is_nan() && js_number("inf").is_nan() && js_number("nan").is_nan());
        assert_eq!(js_number("Infinity"), f64::INFINITY);
    }
}
