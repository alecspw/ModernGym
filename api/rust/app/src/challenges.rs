//! The WebAuthn challenge store (server.js `putChallenge` / `takeChallenge`, :953-978), in `Core`.
//!
//! Every challenge says which ceremony it was handed out for (`kind`), and every route that takes
//! one back accepts only its own kind. Single use: `take` removes it before looking at its expiry.
//! Five minutes, and at most 20,000 at once, the oldest going first (POST /api/login/options is
//! anonymous and unthrottled).
//!
//! Also here: the windows of server.js `auditFail`, which only the anonymous ceremony routes use.
use std::collections::{BTreeMap, HashMap};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde_json::Value;

use crate::rate_limit::Window;

pub const MAX_CHALLENGES: usize = 20000;
pub const TTL_MS: f64 = 5.0 * 60000.0;

/// What a ceremony left for its second half (`{kind, challenge, name?, uid?, code?, sv?, proof?}`).
#[derive(Clone, Debug, Default)]
pub struct Challenge {
    pub kind: &'static str,
    pub challenge: String,
    pub name: Option<String>,
    pub uid: Option<String>,
    pub code: Option<String>,
    /// `sessionVersion(user)` when the options were handed out (`add`).
    pub sv: Option<Value>,
    pub proof: Option<&'static str>,
    /// Set by `put`.
    pub exp: f64,
}

pub struct Mem {
    /// cid -> (insertion number, challenge); `order` keeps the insertion order, oldest first, as a JS Map does.
    map: HashMap<String, (u64, Challenge)>,
    order: BTreeMap<u64, String>,
    next: u64,
    /// server.js FAIL_AUDIT (per event and address) and FAIL_AUDIT_ALL (per event).
    fail_audit: Window,
    fail_audit_all: Window,
}

impl Default for Mem {
    fn default() -> Mem {
        Mem { map: HashMap::new(), order: BTreeMap::new(), next: 0, fail_audit: Window::new(10, 60000.0, 10000), fail_audit_all: Window::new(120, 60000.0, 10000) }
    }
}

impl Mem {
    fn drop_oldest(&mut self) {
        if let Some((_, cid)) = self.order.pop_first() {
            self.map.remove(&cid);
        }
    }

    /// `putChallenge(data)`: a new cid (16 random bytes, base64url) for it.
    pub fn put(&mut self, mut c: Challenge, now: f64) -> String {
        // Node sweeps expired ones once a minute; here they go as soon as they are the oldest. A
        // challenge is never taken back later than Node would allow either way (`take` checks `exp`).
        while self.order.first_key_value().is_some_and(|(_, cid)| self.map.get(cid).is_some_and(|(_, c)| c.exp < now)) {
            self.drop_oldest();
        }
        while self.map.len() >= MAX_CHALLENGES {
            self.drop_oldest();
        }
        let mut b = [0u8; 16];
        getrandom::fill(&mut b).expect("the OS random source");
        let cid = URL_SAFE_NO_PAD.encode(b);
        c.exp = now + TTL_MS;
        self.next += 1;
        self.order.insert(self.next, cid.clone());
        self.map.insert(cid.clone(), (self.next, c));
        cid
    }

    /// `takeChallenge(cid)`: gone after this, whatever it was; `None` when unknown or expired.
    pub fn take(&mut self, cid: Option<&str>, now: f64) -> Option<Challenge> {
        let (n, c) = self.map.remove(cid?)?;
        self.order.remove(&n);
        (c.exp >= now).then_some(c)
    }

    /// Whether `auditFail` writes this line: the first 10 per event and address a minute, 120 per event
    /// from everybody. `reason` gives verified failures their own bucket.
    pub fn audit_fail_allowed(&mut self, ev: &str, reason: Option<&str>, addr: &str, now: f64) -> bool {
        let k = match reason {
            Some(r) => format!("{ev}:{r}"),
            None => ev.to_owned(),
        };
        // `FAIL_AUDIT.take(..) || FAIL_AUDIT_ALL.take(k)`: the second is only counted when the first had room
        self.fail_audit.take(&format!("{k}|{addr}"), now) == 0 && self.fail_audit_all.take(&k, now) == 0
    }

    #[cfg(test)]
    fn len(&self) -> usize {
        self.map.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn login() -> Challenge {
        Challenge { kind: "login", challenge: "c".into(), ..Default::default() }
    }

    #[test]
    fn single_use_and_gone_even_when_expired() {
        let mut m = Mem::default();
        let cid = m.put(login(), 1000.0);
        assert_eq!(cid.len(), 22);
        assert_eq!(m.take(Some(&cid), 1000.0 + TTL_MS).unwrap().kind, "login", "exp < now is the test, so the last millisecond still counts");
        assert!(m.take(Some(&cid), 1000.0).is_none(), "single use");
        let late = m.put(login(), 0.0);
        assert!(m.take(Some(&late), TTL_MS + 1.0).is_none());
        assert_eq!(m.len(), 0, "an expired one is removed by the take that finds it too late");
        assert!(m.take(None, 0.0).is_none());
    }

    #[test]
    fn at_most_twenty_thousand_and_the_oldest_goes_first() {
        let mut m = Mem::default();
        let first = m.put(login(), 0.0);
        let second = m.put(login(), 0.0);
        for _ in 2..MAX_CHALLENGES {
            m.put(login(), 0.0);
        }
        assert_eq!(m.len(), MAX_CHALLENGES);
        let newest = m.put(login(), 0.0);
        assert_eq!(m.len(), MAX_CHALLENGES);
        assert!(m.take(Some(&first), 0.0).is_none(), "the oldest was evicted");
        assert!(m.take(Some(&second), 0.0).is_some());
        assert!(m.take(Some(&newest), 0.0).is_some());
    }

    #[test]
    fn expired_ones_make_room_before_live_ones_are_evicted() {
        let mut m = Mem::default();
        let old = m.put(login(), 0.0);
        let live = m.put(login(), TTL_MS);
        m.put(login(), TTL_MS + 1.0);
        assert_eq!(m.len(), 2);
        assert!(m.take(Some(&old), 0.0).is_none());
        assert!(m.take(Some(&live), TTL_MS + 1.0).is_some());
    }

    #[test]
    fn audit_fail_lets_ten_per_address_and_120_per_event_through() {
        let mut m = Mem::default();
        let ok: Vec<bool> = (0..12).map(|_| m.audit_fail_allowed("auth.login.fail", None, "1.2.3.4", 0.0)).collect();
        assert_eq!(ok.iter().filter(|b| **b).count(), 10);
        assert!(m.audit_fail_allowed("auth.login.fail", Some("x"), "1.2.3.4", 0.0), "a reason is its own bucket");
        assert!(m.audit_fail_allowed("auth.login.fail", None, "1.2.3.4", 60000.0), "a minute later");
        let mut m = Mem::default();
        let all = (0..200).filter(|i| m.audit_fail_allowed("e", None, &format!("10.0.{}.{}", i / 5, i % 5), 0.0)).count();
        assert_eq!(all, 120);
    }
}
