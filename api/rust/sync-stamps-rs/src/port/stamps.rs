//! `sync-stamps.js`, line by line (HANDOFF-rust-plan.md R4, 12.3). The order of statements, of key
//! visits and of writes is the JS one; each function names its JS line. Any divergence is a bug.
//!
//! Known limits, all outside what a JSON document from a client can hold:
//!  - a key that is also an `Object.prototype` name ("constructor", "toString"): JS `k in m` sees
//!    the inherited one; a Rust map does not;
//!  - `stampPut` of a document nested so deep that `JSON.stringify` overflows (RangeError) is not
//!    reproduced here; the body reader caps depth first.
use super::jsv::*;
use crate::js;
use serde_json::Value;
use std::collections::{HashMap, HashSet};

const DEL_FIELDS: &[&str] = &["workouts", "routines", "customEx", "bodyweight", "measurements", "gymCards", "equipProfiles", "favEx"];
const DELETED_MAX: usize = 5000;
const OWN_MERGE: &[&str] = &[
    "_ts", "_rev", "_wid", "_wids", "_unstamped", "_prior", "active", "unit", "unitSet", "resetAt", "resetIds", "deleted", "edited", "undone", "routineOrder", "workouts", "routines", "customEx",
    "equipProfiles", "gymCards", "bodyweight", "measurements", "favEx", "exWeights", "balanceOverrides", "loadKind", "plates", "dbLoad", "dumbbells", "stackWeights", "machineSettings", "exUnit",
    "dayNotes", "dayPhotos", "exMerged", "exGym", "sessionTargets", "exMedia", "recoverySessions", "gymNotes", "journalFolders", "dayForm", "activities",
];
const PER_KEY: &[&str] = &["week", "dayPlan", "dayPlanIds", "exNotes", "barWeights", "exAliases", "exShownName", "programmes", "modules", "bandEx", "liftGoals"];
const STAMPED_MAPS: &[&str] = &[
    "balanceOverrides", "loadKind", "plates", "dbLoad", "dumbbells", "stackWeights", "machineSettings", "exUnit", "dayNotes", "dayPhotos", "exMerged", "exGym", "sessionTargets", "exMedia",
    "recoverySessions", "gymNotes", "journalFolders", "dayForm", "activities",
];
const ENTRY_META: &[&str] = &["id", "_ts", "_f", "_u"];
const ENTRY_LISTS: &[&str] = &["routines", "customEx", "equipProfiles", "gymCards", "workouts"];
const ORDER_KEY: &str = "routineOrder";
const PRIOR_KEEP: usize = 6;
const PRIOR_MAX: usize = 5000;
const CHALLENGE_MONTHS: usize = 24;
const CHALLENGE_PICKS: usize = 3;
const COACH_NAMESPACE_MAX: usize = 256 * 1024;
const NOT_KEPT: &[&str] = &["_rev", "_wid", "_wids", "_unstamped", "_prior", "active", "resetAt", "resetIds", "deleted", "edited"];
const BOOKKEEPING: &[&str] = &["_ts", "_f", "_u", "_rev", "_wid", "_wids", "_unstamped", "_prior", "edited", "deleted", "undone"];

fn own_merge(k: &str) -> bool {
    OWN_MERGE.contains(&k)
}
fn not_kept(k: &str) -> bool {
    NOT_KEPT.contains(&k)
}
fn entry_meta(k: &str) -> bool {
    ENTRY_META.contains(&k)
}
fn v139_drops(place: &str) -> &'static [&'static str] {
    match place {
        "state" => &["showRir"],
        "routines" => &["excludeFromProgression"],
        "routines.ex" => &[
            "id", "sg", "sets", "min", "speed", "mode", "sec", "weight", "bodyweight", "prog", "inc", "deloadFactor", "note", "warmupSets", "restSec", "reps", "side", "repsMin", "repsMax",
            "intensifier",
        ],
        "customEx" => &["media", "url"],
        "workouts" => &["media", "note", "name", "bw", "prs", "vol", "routineIds"],
        "workouts.entries" => &["sg", "note", "notePin", "noProg", "topW"],
        "workouts.entries.sets" => &["w", "r", "sec", "min", "km", "dist", "speed", "rir", "rpe", "planSec", "note", "done", "weightOrigin", "at", "sides", "type", "drops", "clusters", "warmup"],
        _ => &[],
    }
}
fn nested(place: &str) -> &'static [&'static str] {
    match place {
        "routines" => &["ex"],
        "workouts" => &["entries"],
        "workouts.entries" => &["sets"],
        _ => &[],
    }
}

// ---- DEL_LISTS / DEL_TIME -------------------------------------------------------------------

/// `String(key(x))` for DEL_LISTS[f].
fn del_key(f: &str, x: &Value) -> String {
    match f {
        "workouts" => {
            // workoutKey: `w?.id != null ? w.id : `${w?.d}|${w?.start}``
            let id = get(Some(x), "id");
            if id.is_some_and(|v| !v.is_null()) { jstr(id) } else { format!("{}|{}", jstr(get(Some(x), "d")), jstr(get(Some(x), "start"))) }
        }
        "bodyweight" | "measurements" => jstr(get(Some(x), "d")),
        "favEx" => jstr(Some(x)),
        _ => jstr(get(Some(x), "id")),
    }
}
/// DEL_TIME[f](x); `favEx` has none (`() => 0`).
fn del_time(f: &str, x: &Value) -> f64 {
    let x = Some(x);
    match f {
        "workouts" => {
            let a = n0(get(x, "_ts"));
            if a != 0.0 {
                return a;
            }
            let b = n0(get(x, "end"));
            if b != 0.0 {
                return b;
            }
            n0(get(x, "start"))
        }
        "routines" | "customEx" | "gymCards" | "equipProfiles" => n0(get(x, "_ts")),
        "bodyweight" | "measurements" => n0(get(x, "t")),
        _ => 0.0,
    }
}

fn cap_stamps(m: &mut Obj) {
    if m.len() <= DELETED_MAX {
        return;
    }
    let mut ks = keys(m);
    js::sort(&mut ks, |x, y| num(m.get(x)).abs() - num(m.get(y)).abs());
    let n = ks.len() - DELETED_MAX;
    for k in &ks[..n] {
        m.shift_remove(k);
    }
}

fn later_del(v: Option<&Value>, cur: Option<&Value>) -> bool {
    let (x, y) = (n0(v), n0(cur));
    x.abs() > y.abs() || (x.abs() == y.abs() && x < y)
}

/// mergeDeletions (88). `None` is JS `null`.
pub fn merge_deletions(a: Option<&Value>, b: Option<&Value>) -> Option<Value> {
    let mut out = Obj::new();
    for &f in DEL_FIELDS {
        let x = as_map(get(a, f)).unwrap_or(empty());
        let y = as_map(get(b, f)).unwrap_or(empty());
        let mut m = x.clone();
        for (k, v) in entries(y) {
            if !m.contains_key(&k) || later_del(Some(&v), m.get(&k)) {
                m.insert(k, v);
            }
        }
        if !m.is_empty() {
            cap_stamps(&mut m);
            out.insert(f.to_string(), Value::Object(m));
        }
    }
    if out.is_empty() { None } else { Some(Value::Object(out)) }
}

/// mergeEdits (101).
pub fn merge_edits(a: Option<&Value>, b: Option<&Value>) -> Option<Value> {
    let x = as_map(a).unwrap_or(empty());
    let y = as_map(b).unwrap_or(empty());
    let mut out = x.clone();
    for (k, v) in entries(y) {
        if n0(out.get(&k)) < n0(Some(&v)) {
            out.insert(k, v);
        }
    }
    if out.is_empty() { None } else { Some(Value::Object(out)) }
}

/// highestStamp (109).
pub fn highest_stamp(s: Option<&Value>) -> f64 {
    as_map(s).map_or(0.0, highest_stamp_obj)
}
fn highest_stamp_obj(s: &Obj) -> f64 {
    let mut m = 0.0f64;
    let mut see = |v: Option<&Value>| {
        let n = n0(v).abs();
        if n > m {
            m = n;
        }
    };
    see(s.get("_ts"));
    see(get(s.get("unitSet"), "at"));
    see(s.get("resetAt"));
    if let Some(Value::Object(e)) = s.get("edited") {
        e.values().for_each(|v| see(Some(v)));
    }
    if let Some(Value::Object(d)) = s.get("deleted") {
        for f in d.values() {
            if let Value::Object(f) = f {
                f.values().for_each(|v| see(Some(v)));
            }
        }
    }
    for &f in ENTRY_LISTS {
        for x in list(s.get(f)) {
            let Value::Object(x) = x else { continue };
            see(x.get("_ts"));
            if let Some(Value::Object(fm)) = x.get("_f") {
                fm.values().for_each(|v| see(Some(v)));
            }
        }
    }
    for &f in STAMPED_MAPS {
        if let Some(Value::Object(mm)) = s.get(f) {
            for v in mm.values() {
                see(if is_map(Some(v)) { get(Some(v), "_ts") } else { None });
            }
        }
    }
    for e in list(s.get("bodyweight")).iter().chain(list(s.get("measurements"))) {
        if let Value::Object(e) = e {
            see(e.get("t"));
        }
    }
    m
}

/// stampEntry (131). Mutates `x`. `now` is whatever the caller passed (a number in the module's own
/// calls); `None` is `undefined`, kept as the wire's marker.
pub fn stamp_entry(old: Option<&Value>, x: &mut Value, now: Option<&Value>) {
    // An array is `typeof 'object'` too, but what JS sets on it never shows in JSON.
    if let Value::Object(x) = x {
        let nv = now.cloned().unwrap_or_else(js::undefined);
        match old {
            Some(Value::Object(o)) => stamp_entry_obj(Some(o), x, &nv),
            // An array has its indices as keys and no `_f`.
            Some(Value::Array(a)) => stamp_entry_obj(Some(&a.iter().enumerate().map(|(i, v)| (i.to_string(), v.clone())).collect()), x, &nv),
            _ => stamp_entry_obj(None, x, &nv),
        }
    }
}
fn stamp_entry_obj(old: Option<&Obj>, x: &mut Obj, now: &Value) {
    x.insert("_ts".into(), now.clone());
    let Some(old) = old else { return };
    let mut f = as_map(old.get("_f")).cloned().unwrap_or_default();
    for k in union_keys(old, x) {
        if entry_meta(&k) {
            continue;
        }
        if old.contains_key(&k) != x.contains_key(&k) || !same(old.get(&k), x.get(&k)) {
            f.insert(k, now.clone());
        }
    }
    let u = settle_marks(x.get("_u"), &f, now);
    if f.is_empty() {
        x.shift_remove("_f");
    } else {
        x.insert("_f".into(), Value::Object(f));
    }
    match u {
        Some(u) => {
            x.insert("_u".into(), u);
        }
        None => {
            x.shift_remove("_u");
        }
    }
}
fn settle_marks(marks: Option<&Value>, stamps: &Obj, now: &Value) -> Option<Value> {
    let marks = as_map(marks)?;
    let mut out = Obj::new();
    for (k, m) in entries(marks) {
        let Value::Array(m) = &m else { continue };
        let at = n0(stamps.get(&k));
        if m.len() == 2 && strict_eq(Some(&fval(at)), Some(now)) {
            out.insert(k, Value::Array(vec![fval(n0(m.first())), fval(n0(m.get(1))), now.clone()]));
        } else if m.len() == 3 && at > 0.0 && num(m.get(2)) == at {
            out.insert(k, Value::Array(m.clone()));
        }
    }
    if out.is_empty() { None } else { Some(Value::Object(out)) }
}
fn same_entry(a: &Obj, b: &Obj) -> bool {
    let z = |m: &Obj| {
        let mut m = m.clone();
        for k in ["_ts", "_f", "_u"] {
            m.insert(k.into(), fval(0.0));
        }
        Value::Object(m)
    };
    same(Some(&z(a)), Some(&z(b)))
}

// ---- _unstamped, _prior -----------------------------------------------------------------------

fn own_stamp(m: Option<&Value>, k: &str, v: Option<&Value>) -> bool {
    let Some(Value::Object(m)) = m else {
        return false;
    };
    let n = num(m.get(k));
    n > 0.0 && n == num(v)
}
fn imul_fnv(a: u32, c: u32) -> u32 {
    (a ^ c).wrapping_mul(0x0100_0193)
}
fn radix36(mut n: u32) -> String {
    if n == 0 {
        return "0".into();
    }
    let mut d = Vec::new();
    while n > 0 {
        d.push(std::char::from_digit(n % 36, 36).unwrap_or('0'));
        n /= 36;
    }
    d.iter().rev().collect()
}
fn fingerprint(sent: Option<&Obj>) -> String {
    let Some(sent) = sent else {
        return "none".into();
    };
    let mut ks = keys(sent);
    sort_strings(&mut ks);
    let arr = Value::Array(ks.iter().map(|k| Value::Array(vec![Value::String(k.clone()), sent[k.as_str()].clone()])).collect());
    let text = jsjson::to_compact(&arr);
    let s: Vec<u16> = String::from_utf8_lossy(&text).encode_utf16().collect();
    let (mut a, mut b) = (0x811c_9dc5u32, 5381u32);
    for &c in &s {
        let c = u32::from(c);
        a = imul_fnv(a, c);
        b = b.wrapping_mul(33).wrapping_add(c);
    }
    format!("{}.{}.{}", s.len(), radix36(a), radix36(b))
}
fn value_hash(v: Option<&Value>) -> String {
    let text = match v {
        None => b"u".to_vec(),
        Some(v) => jsjson::to_compact(v),
    };
    let s: Vec<u16> = String::from_utf8_lossy(&text).encode_utf16().collect();
    let mut a = 0x811c_9dc5u32;
    for &c in &s {
        a = imul_fnv(a, u32::from(c));
    }
    format!("{}.{}", s.len(), radix36(a))
}

/// ownRecord (180). `fp` is `undefined` when None.
fn own_record(next: &Obj, now: f64, own: Option<&Obj>, fp: Option<&Value>) -> Option<Value> {
    let mut ed = Obj::new();
    let mut f = Obj::new();
    if let Some(e) = as_map(next.get("edited")) {
        for (k, v) in entries(e) {
            if num(Some(&v)) == now || own_stamp(own.and_then(|o| o.get("ed")), &k, Some(&v)) {
                ed.insert(k, fval(num(Some(&v))));
            }
        }
    }
    for &l in ENTRY_LISTS {
        for x in list(next.get(l)) {
            let Value::Object(x) = x else { continue };
            let Some(id) = x.get("id").filter(|v| !v.is_null()) else {
                continue;
            };
            let Some(Value::Object(xf)) = x.get("_f") else {
                continue;
            };
            let key = format!("{l}|{}", jstr(Some(id)));
            let mut m = Obj::new();
            let own_f = as_map(own.and_then(|o| o.get("f"))).and_then(|o| o.get(&key));
            for (k, v) in entries(xf) {
                if num(Some(&v)) == now || own_stamp(own_f, &k, Some(&v)) {
                    m.insert(k, fval(num(Some(&v))));
                }
            }
            if !m.is_empty() {
                f.insert(key, Value::Object(m));
            }
        }
    }
    if ed.is_empty() && f.is_empty() {
        return None;
    }
    let mut out = Obj::new();
    if let Some(fp) = fp {
        out.insert("fp".into(), fp.clone());
    }
    if !ed.is_empty() {
        out.insert("ed".into(), Value::Object(ed));
    }
    if !f.is_empty() {
        out.insert("f".into(), Value::Object(f));
    }
    Some(Value::Object(out))
}

/// The entry of `list` per id, a later one over an earlier (`new Map(list.map(x => [x.id, x]))`).
fn by_id(items: &[Value]) -> HashMap<String, &Obj> {
    let mut m = HashMap::new();
    for x in items {
        if let Value::Object(o) = x
            && let Some(id) = o.get("id").filter(|v| !v.is_null())
            && let Some(k) = szero(Some(id))
        {
            m.insert(k, o);
        }
    }
    m
}

/// notePrior (218). `chal_undef`: `next.challenges` was set to `undefined` (key present, no value).
fn note_prior(cur: &Obj, next: &mut Obj, chal_undef: bool) {
    let cur_prior = as_map(cur.get("_prior"));
    let mut pr = cur_prior.cloned().unwrap_or_default();
    let note = |pr: &mut Obj, key: String, b: Option<&Value>, a: Option<&Value>| {
        if same(b, a) {
            return;
        }
        let h = value_hash(b);
        pr.shift_remove(&key);
        let mut l: Vec<Value> = list(cur_prior.and_then(|p| p.get(&key))).iter().filter(|x| !matches!(x, Value::String(s) if *s == h)).cloned().collect();
        l.push(Value::String(h));
        let skip = l.len().saturating_sub(PRIOR_KEEP);
        pr.insert(key, Value::Array(l.split_off(skip)));
    };
    for k in union_keys(cur, next) {
        if own_merge(&k) {
            continue;
        }
        if PER_KEY.contains(&k.as_str()) {
            let pm = as_map(cur.get(&k)).unwrap_or(empty());
            let nm = as_map(next.get(&k)).unwrap_or(empty());
            for s in union_keys(pm, nm) {
                note(&mut pr, format!("{k}.{s}"), pm.get(&s), nm.get(&s));
            }
        } else if next.contains_key(&k) {
            note(&mut pr, k.clone(), cur.get(&k), next.get(&k));
        } else if chal_undef && k == "challenges" {
            note(&mut pr, k.clone(), cur.get(&k), None);
        }
    }
    let mut live: HashSet<String> = HashSet::new();
    for &f in ENTRY_LISTS {
        let before = by_id(list(cur.get(f)));
        for x in list(next.get(f)) {
            let Value::Object(x) = x else { continue };
            let Some(id) = x.get("id").filter(|v| !v.is_null()) else {
                continue;
            };
            live.insert(format!("{f}|{}", jstr(Some(id))));
            let Some(o) = szero(Some(id)).and_then(|k| before.get(&k)) else {
                continue;
            };
            if same_entry(o, x) {
                continue;
            }
            for k in union_keys(o, x) {
                if !entry_meta(&k) {
                    note(&mut pr, format!("{f}|{}|{k}", jstr(Some(id))), o.get(&k), x.get(&k));
                }
            }
        }
    }
    for key in keys(&pr) {
        if !ENTRY_LISTS.iter().any(|f| key.starts_with(&format!("{f}|"))) {
            continue;
        }
        let cut = key.rfind('|').unwrap_or(0);
        if !live.contains(&key[..cut]) {
            pr.shift_remove(&key);
        }
    }
    let ks = keys(&pr);
    for key in &ks[..ks.len().saturating_sub(PRIOR_MAX)] {
        pr.shift_remove(key);
    }
    if pr.is_empty() {
        next.shift_remove("_prior");
    } else {
        next.insert("_prior".into(), Value::Object(pr));
    }
}

// ---- step 2 -----------------------------------------------------------------------------------

/// What `x?.id` of an entry is for pairing, in the sense of `Set`/`Map`/`===`.
#[derive(PartialEq, Eq, Hash, Clone)]
enum Ident {
    Prim(String),
    Obj(usize),
}
fn ident(i: usize, id: &Value) -> Ident {
    szero(Some(id)).map_or(Ident::Obj(i), Ident::Prim)
}

/// orderMoved (452).
pub fn order_moved(a: Option<&Value>, b: Option<&Value>) -> bool {
    let ids = |l: Option<&Value>| -> Vec<Value> { list(l).iter().filter_map(|r| get(Some(r), "id")).filter(|v| !v.is_null()).cloned().collect() };
    let (ida, idb) = (ids(a), ids(b));
    let prim = |v: &Value| szero(Some(v));
    let in_a: HashSet<String> = ida.iter().filter_map(prim).collect();
    let in_b: HashSet<String> = idb.iter().filter_map(prim).collect();
    let fa: Vec<Value> = ida.into_iter().filter(|v| prim(v).is_some_and(|k| in_b.contains(&k))).collect();
    let fb: Vec<Value> = idb.into_iter().filter(|v| prim(v).is_some_and(|k| in_a.contains(&k))).collect();
    jsjson::to_compact(&Value::Array(fa)) != jsjson::to_compact(&Value::Array(fb))
}

/// inOrderOf (459).
fn in_order_of(order: Option<&Value>, xs: Option<&Value>) -> Vec<Value> {
    let xs = list(xs);
    fn id_of(x: &Value) -> Option<&Value> {
        get(Some(x), "id").filter(|v| !v.is_null())
    }
    let mut by: HashMap<String, usize> = HashMap::new();
    for (i, x) in xs.iter().enumerate() {
        if let Some(Ident::Prim(k)) = id_of(x).map(|id| ident(i, id)) {
            by.insert(k, i);
        }
    }
    // Each item with the identity of its id (an object id is only equal to itself: its index).
    let mut out: Vec<(Value, Option<Ident>)> = Vec::new();
    for x in list(order) {
        if let Some(&i) = id_of(x).and_then(|id| szero(Some(id))).and_then(|k| by.get(&k)) {
            out.push((xs[i].clone(), Some(ident(i, id_of(&xs[i]).unwrap_or(&Value::Null)))));
        }
    }
    let mut at: HashSet<Ident> = out.iter().filter_map(|(_, id)| id.clone()).collect();
    let mut prev: Option<Ident> = None;
    for (i, x) in xs.iter().enumerate() {
        let Some(id) = id_of(x) else {
            out.push((x.clone(), None));
            continue;
        };
        let idn = ident(i, id);
        if !at.contains(&idn) {
            let pos = prev.as_ref().map_or(0, |p| out.iter().position(|(_, id)| id.as_ref() == Some(p)).map_or(0, |j| j + 1));
            out.insert(pos, (x.clone(), Some(idn.clone())));
            at.insert(idn.clone());
        }
        prev = Some(idn);
    }
    out.into_iter().map(|(v, _)| v).collect()
}

/// pairItems (525): which item of `a` each item of `b` is, as index pairs.
fn pair_items(a: &[Value], b: &[Value]) -> Vec<(usize, usize)> {
    fn ids(xs: &[Value]) -> Vec<Option<&Value>> {
        xs.iter().map(|x| get(Some(x), "id")).collect()
    }
    let (ia, ib) = (ids(a), ids(b));
    let not_null = |v: &Option<&Value>| v.is_some_and(|v| !v.is_null());
    // Set(xs).size === xs.length: an object or array id is its own value.
    let unique = |xs: &[Option<&Value>]| {
        xs.iter().all(not_null) && {
            let mut seen = HashSet::new();
            xs.iter().all(|v| szero(*v).is_none_or(|k| seen.insert(k)))
        }
    };
    if unique(&ia) && unique(&ib) {
        let by: HashMap<String, usize> = ia.iter().enumerate().filter_map(|(i, v)| szero(*v).map(|k| (k, i))).collect();
        return ib.iter().enumerate().filter_map(|(j, v)| szero(*v).and_then(|k| by.get(&k)).map(|&i| (i, j))).collect();
    }
    if ia.iter().all(not_null) && ib.iter().all(not_null) && a.len() * b.len() <= 40000 {
        let mut l = vec![vec![0usize; b.len() + 1]; a.len() + 1];
        for i in (0..a.len()).rev() {
            for j in (0..b.len()).rev() {
                l[i][j] = if same(ia[i], ib[j]) { l[i + 1][j + 1] + 1 } else { l[i + 1][j].max(l[i][j + 1]) };
            }
        }
        let (mut i, mut j) = (0, 0);
        let mut out = Vec::new();
        while i < a.len() && j < b.len() {
            if same(ia[i], ib[j]) {
                out.push((i, j));
                i += 1;
                j += 1;
            } else if l[i + 1][j] >= l[i][j + 1] {
                i += 1;
            } else {
                j += 1;
            }
        }
        return out;
    }
    if a.len() != b.len() || ia.iter().zip(&ib).any(|(x, y)| !strict_eq(*x, *y)) {
        return Vec::new();
    }
    (0..b.len()).map(|i| (i, i)).collect()
}

/// keepKeys (507). Mutates `x`.
fn keep_keys(old: &Obj, x: &mut Obj, place: &str) {
    let drops = v139_drops(place);
    for k in keys(old) {
        if x.contains_key(&k) || drops.contains(&k.as_str()) || entry_meta(&k) || (place == "state" && not_kept(&k)) {
            continue;
        }
        x.insert(k.clone(), clone_json(&old[k.as_str()]));
    }
    for f in nested(place) {
        let (Some(Value::Array(a)), Some(Value::Array(b))) = (old.get(*f), x.get_mut(*f)) else {
            continue;
        };
        for (i, j) in pair_items(a, b) {
            if let (Value::Object(o), Value::Object(n)) = (&a[i], &mut b[j]) {
                keep_keys(o, n, &format!("{place}.{f}"));
            }
        }
    }
}
/// keepUnknown (548).
pub fn keep_unknown(cur: &Value, next: &mut Value) {
    if let (Value::Object(cur), Value::Object(next)) = (cur, next) {
        keep_unknown_obj(cur, next);
    }
}
fn keep_unknown_obj(cur: &Obj, next: &mut Obj) {
    keep_keys(cur, next, "state");
    for &f in ENTRY_LISTS {
        let (Some(Value::Array(c)), Some(Value::Array(n))) = (cur.get(f), next.get_mut(f)) else {
            continue;
        };
        let before = by_id(c);
        for x in n.iter_mut() {
            let Value::Object(x) = x else { continue };
            let Some(id) = x.get("id").filter(|v| !v.is_null()) else {
                continue;
            };
            if let Some(o) = szero(Some(id)).and_then(|k| before.get(&k)) {
                keep_keys(o, x, f);
            }
        }
    }
}

/// Puts `m` back as `next[key]` (in place when the key is there).
fn put_back(next: &mut Obj, key: &str, m: Obj, was_map: bool) {
    if !m.is_empty() || was_map {
        next.insert(key.into(), Value::Object(m));
    }
}
fn take_map(next: &mut Obj, key: &str) -> (Obj, bool) {
    match next.get_mut(key) {
        Some(Value::Object(m)) => (std::mem::take(m), true),
        _ => (Obj::new(), false),
    }
}

/// stampUnstamped (254).
fn stamp_unstamped(cur: &Obj, next: &mut Obj, sent: Option<&Obj>, now: f64, own: Option<&Obj>) {
    let pr = as_map(cur.get("_prior")).unwrap_or(empty());
    let was_before = |key: &str, v: Option<&Value>| match pr.get(key) {
        Some(Value::Array(a)) => {
            let h = value_hash(v);
            a.iter().any(|x| matches!(x, Value::String(s) if *s == h))
        }
        _ => true,
    };
    // Removals.
    let (mut del, del_was_map) = take_map(next, "deleted");
    for &f in DEL_FIELDS {
        let have: HashSet<String> = list(next.get(f)).iter().filter(|x| !x.is_null()).map(|x| del_key(f, x)).collect();
        for x in list(cur.get(f)) {
            if x.is_null() {
                continue;
            }
            let k = del_key(f, x);
            if have.contains(&k) {
                continue;
            }
            if !matches!(del.get(f), Some(Value::Object(_))) {
                del.insert(f.into(), Value::Object(Obj::new()));
            }
            let Some(Value::Object(m)) = del.get_mut(f) else {
                continue;
            };
            let t = del_time(f, x);
            let have_stamp = num(m.get(&k));
            if !(have_stamp > 0.0 && have_stamp >= t) {
                m.insert(k, fval(now.max(t + 1.0)));
            }
        }
        if let Some(Value::Object(m)) = del.get_mut(f) {
            cap_stamps(m);
        }
    }
    put_back(next, "deleted", del, del_was_map);
    // Settings and plan days.
    let (mut ed, ed_was_map) = take_map(next, "edited");
    let mine = sent.unwrap_or(empty());
    let theirs = as_map(cur.get("edited")).unwrap_or(empty());
    let moved = |k: &str| n0(mine.get(k)) > n0(theirs.get(k));
    let stale = |k: &str| sent.is_some() && n0(theirs.get(k)) > n0(mine.get(k)) && !own_stamp(own.and_then(|o| o.get("ed")), k, theirs.get(k));
    for k in union_keys(cur, next) {
        if own_merge(&k) {
            continue;
        }
        let p = cur.get(&k);
        if PER_KEY.contains(&k.as_str()) {
            let pm = as_map(p).cloned().unwrap_or_default();
            let nm = as_map(next.get(&k)).cloned().unwrap_or_default();
            for s in union_keys(&pm, &nm) {
                let sk = format!("{k}.{s}");
                if pm.contains_key(&s) == nm.contains_key(&s) && same(pm.get(&s), nm.get(&s)) {
                    continue;
                }
                if stale(&sk) && was_before(&sk, nm.get(&s)) {
                    if !matches!(next.get(&k), Some(Value::Object(_))) {
                        next.insert(k.clone(), Value::Object(Obj::new()));
                    }
                    if let Some(Value::Object(into)) = next.get_mut(&k) {
                        match pm.get(&s) {
                            Some(v) => {
                                into.insert(s.clone(), clone_json(v));
                            }
                            None => {
                                into.shift_remove(&s);
                            }
                        }
                    }
                } else if !moved(&sk) {
                    ed.insert(sk, fval(now));
                }
            }
        } else if let Some(n) = next.get(&k).cloned()
            && !same(p, Some(&n))
        {
            if stale(&k) && was_before(&k, Some(&n)) {
                match cur.get(&k) {
                    Some(v) => {
                        next.insert(k.clone(), clone_json(v));
                    }
                    None => {
                        next.shift_remove(&k);
                    }
                }
            } else if !moved(&k) {
                ed.insert(k.clone(), fval(now));
            }
        }
    }
    // The order of the routines.
    if is_array(next.get("routines")) && order_moved(cur.get("routines"), next.get("routines")) {
        if stale(ORDER_KEY) {
            let r = in_order_of(cur.get("routines"), next.get("routines"));
            next.insert("routines".into(), Value::Array(r));
        } else if !moved(ORDER_KEY) {
            ed.insert(ORDER_KEY.into(), fval(now));
        }
    }
    put_back(next, "edited", ed, ed_was_map);
    // Entries edited without stamps of their own.
    for &f in ENTRY_LISTS {
        let before = by_id(list(cur.get(f)));
        let Some(Value::Array(items)) = next.get_mut(f) else {
            continue;
        };
        for x in items.iter_mut() {
            let Value::Object(x) = x else { continue };
            let Some(id) = x.get("id").filter(|v| !v.is_null()).cloned() else {
                continue;
            };
            let Some(old) = szero(Some(&id)).and_then(|k| before.get(&k).copied()) else {
                if f != "workouts" && x.get("_ts").is_none_or(Value::is_null) {
                    x.insert("_ts".into(), fval(now));
                }
                continue;
            };
            if same_entry(old, x) {
                continue;
            }
            if sent.is_some() || is_map(x.get("_f")) {
                let base = as_map(x.get("_f")).cloned().unwrap_or_default();
                let of = as_map(old.get("_f")).unwrap_or(empty());
                let key = format!("{f}|{}", jstr(Some(&id)));
                for k in union_keys(old, x) {
                    if entry_meta(&k) || n0(of.get(&k)) <= n0(base.get(&k)) {
                        continue;
                    }
                    if own_stamp(as_map(own.and_then(|o| o.get("f"))).and_then(|o| o.get(&key)), &k, of.get(&k)) {
                        continue;
                    }
                    if old.contains_key(&k) == x.contains_key(&k) && same(old.get(&k), x.get(&k)) {
                        continue;
                    }
                    if !was_before(&format!("{key}|{k}"), x.get(&k)) {
                        continue;
                    }
                    match old.get(&k) {
                        Some(v) => {
                            x.insert(k.clone(), clone_json(v));
                        }
                        None => {
                            x.shift_remove(&k);
                        }
                    }
                }
                let mut fx = base;
                for (k, v) in entries(of) {
                    if n0(fx.get(&k)) < n0(Some(&v)) {
                        fx.insert(k, v);
                    }
                }
                if fx.is_empty() {
                    x.shift_remove("_f");
                } else {
                    x.insert("_f".into(), Value::Object(fx));
                }
                if same_entry(old, x) {
                    x.insert("_ts".into(), fval(n0(x.get("_ts")).max(n0(old.get("_ts")))));
                    continue;
                }
            }
            stamp_entry_obj(Some(old), x, &fval(now));
        }
    }
}

// ---- challenges -------------------------------------------------------------------------------

fn ch_id(s: &str) -> bool {
    let b = s.as_bytes();
    (1..=32).contains(&b.len()) && b[0].is_ascii_lowercase() && b[1..].iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}
fn ch_month(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 7 && b[..4].iter().all(u8::is_ascii_digit) && b[4] == b'-' && matches!((b[5], b[6]), (b'0', b'1'..=b'9') | (b'1', b'0'..=b'2'))
}
/// `CH_ID.test(v)`: the test coerces to a string, so `undefined` is "undefined" and passes.
fn ch_id_test(v: Option<&Value>) -> bool {
    ch_id(&jstr(v))
}
fn clean_challenge_pick(p: &Value) -> Option<Value> {
    let Value::Object(p) = p else { return None };
    if !ch_id_test(p.get("id")) {
        return None;
    }
    let n = num(p.get("n"));
    if !n.is_finite() || n <= 0.0 || n > 1e7 {
        return None;
    }
    let mut out = Obj::new();
    if let Some(id) = p.get("id") {
        out.insert("id".into(), id.clone());
    }
    out.insert("n".into(), fval(n));
    if let Some(u @ Value::String(s)) = p.get("u")
        && (s == "kg" || s == "lb")
    {
        out.insert("u".into(), u.clone());
    }
    Some(Value::Object(out))
}
fn clean_challenge_month(v: &Value) -> Option<Value> {
    let Value::Object(v) = v else { return None };
    let mut picked: Vec<Value> = Vec::new();
    for p in list(v.get("picked")) {
        if let Some(c) = clean_challenge_pick(p)
            && !picked.iter().any(|x| strict_eq(get(Some(x), "id"), get(Some(&c), "id")))
        {
            picked.push(c);
        }
        if picked.len() >= CHALLENGE_PICKS {
            break;
        }
    }
    let ids: Vec<Option<&Value>> = picked.iter().map(|p| get(Some(p), "id")).collect();
    let mut seen = HashSet::new();
    let mut done: Vec<String> = list(v.get("done"))
        .iter()
        .filter_map(|id| match id {
            Value::String(s) if ch_id(s) => Some(s.clone()),
            _ => None,
        })
        .filter(|s| seen.insert(s.clone()))
        .filter(|s| ids.is_empty() || ids.iter().any(|i| matches!(i, Some(Value::String(t)) if t == s)))
        .take(CHALLENGE_PICKS)
        .collect();
    sort_strings(&mut done);
    let at = num(v.get("at"));
    if picked.is_empty() && done.is_empty() {
        return None;
    }
    let mut out = Obj::new();
    out.insert("picked".into(), Value::Array(picked));
    out.insert("done".into(), Value::Array(done.into_iter().map(Value::String).collect()));
    out.insert("at".into(), fval(if at.is_finite() && at > 0.0 { at } else { 0.0 }));
    Some(Value::Object(out))
}
/// cleanChallenges (371).
pub fn clean_challenges(v: Option<&Value>) -> Option<Value> {
    let v = as_map(v)?;
    let mut ms: Vec<String> = keys(v).into_iter().filter(|k| ch_month(k)).collect();
    sort_strings(&mut ms);
    let skip = ms.len().saturating_sub(CHALLENGE_MONTHS);
    let mut out = Obj::new();
    for k in &ms[skip..] {
        if let Some(m) = clean_challenge_month(&v[k.as_str()]) {
            out.insert(k.clone(), m);
        }
    }
    if out.is_empty() { None } else { Some(Value::Object(out)) }
}
/// mergeChallenges (380).
pub fn merge_challenges(a: Option<&Value>, b: Option<&Value>) -> Option<Value> {
    let (x, y) = (clean_challenges(a), clean_challenges(b));
    let (xm, ym) = match (&x, &y) {
        (Some(Value::Object(xm)), Some(Value::Object(ym))) => (xm, ym),
        _ => return x.or(y),
    };
    let mut out = Obj::new();
    for k in union_keys(xm, ym) {
        let (p, q) = (xm.get(&k), ym.get(&k));
        let (Some(p), Some(q)) = (p, q) else {
            if let Some(v) = p.or(q) {
                out.insert(k, v.clone());
            }
            continue;
        };
        let picked = |v: &Value| get(Some(v), "picked").cloned().unwrap_or(Value::Array(vec![]));
        let (pp, qp) = (picked(p), picked(q));
        let at = |v: &Value| {
            let a = n0(get(Some(v), "at"));
            if a == 0.0 { f64::INFINITY } else { a }
        };
        let first = if list(Some(&qp)).is_empty() {
            p
        } else if list(Some(&pp)).is_empty() {
            q
        } else if at(p) < at(q) {
            p
        } else if at(q) < at(p) {
            q
        } else if str_le(&jsjson::to_compact(&pp), &jsjson::to_compact(&qp)) {
            p
        } else {
            q
        };
        let done: Vec<Value> = list(get(Some(p), "done")).iter().chain(list(get(Some(q), "done"))).cloned().collect();
        let mut m = Obj::new();
        m.insert("picked".into(), picked(first));
        m.insert("done".into(), Value::Array(done));
        m.insert("at".into(), get(Some(first), "at").cloned().unwrap_or(fval(0.0)));
        out.insert(k, Value::Object(m));
    }
    clean_challenges(Some(&Value::Object(out)))
}

// ---- coach ------------------------------------------------------------------------------------

fn id_string(x: &Value) -> Option<String> {
    get(Some(x), "id").filter(|v| !v.is_null()).map(|v| jstr(Some(v)))
}
/// snapshotKey (401): `None` is `null`.
pub fn snapshot_key(x: Option<&Value>) -> Option<String> {
    let x = x.filter(|v| v.is_object())?;
    Some(id_string(x).unwrap_or_else(|| {
        let at = fval(n0(get(Some(x), "at")));
        let pid = get(Some(x), "proposalId").filter(|v| !v.is_null());
        format!("{}|{}", jstr(Some(&at)), if pid.is_some() { jstr(pid) } else { String::new() })
    }))
}
fn coach_key(f: &str, x: &Value) -> Option<String> {
    if f == "snapshots" {
        snapshot_key(Some(x))
    } else if x.is_object() {
        id_string(x)
    } else {
        None
    }
}
fn union_in_time(f: &str, xs: Option<&Value>, ys: Option<&Value>) -> Vec<Value> {
    struct E {
        x: Value,
        at: f64,
        from: u8,
    }
    let mut seen: HashSet<String> = HashSet::new();
    let mut out: Vec<E> = Vec::new();
    for (from, l) in [(0u8, list(xs)), (1u8, list(ys))] {
        let mut at = 0.0;
        for x in l {
            if x.is_null() {
                continue;
            }
            let k = coach_key(f, x);
            let a = num(get(Some(x), "at"));
            if a > 0.0 {
                at = a;
            }
            let Some(k) = k else {
                if from == 0 {
                    out.push(E { x: x.clone(), at, from });
                }
                continue;
            };
            if !seen.insert(k) {
                continue;
            }
            out.push(E { x: x.clone(), at, from });
        }
    }
    js::sort(&mut out, |a, b| {
        let d = a.at - b.at;
        if d != 0.0 && !d.is_nan() { d } else { f64::from(a.from) - f64::from(b.from) }
    });
    // The comparator above has no `i` tie-break because the sort is stable and `out` is in `i` order.
    out.into_iter().map(|e| e.x).collect()
}
/// mergeCoach (422): `Ok(None)` is `undefined`; `Err` where JS throws.
pub fn merge_coach(win: Option<&Value>, other: Option<&Value>) -> Result<Option<Value>, String> {
    let (Some(Value::Object(w)), Some(Value::Object(o))) = (win, other) else {
        return Ok(win.cloned());
    };
    let mut out = w.clone();
    for f in ["chat", "log", "snapshots"] {
        if !is_array(w.get(f)) && !is_array(o.get(f)) {
            continue;
        }
        out.insert(f.into(), Value::Array(union_in_time(f, w.get(f), o.get(f))));
    }
    let mut used: HashSet<String> = HashSet::new();
    let mut by_proposal: Vec<Value> = Vec::new();
    for e in list(out.get("log")) {
        let Value::Object(eo) = e else { continue };
        if !matches!(eo.get("kind"), Some(Value::String(k)) if k == "revert") {
            continue;
        }
        if let Some(s) = eo.get("snap").filter(|v| !v.is_null()) {
            used.insert(jstr(Some(s)));
        } else if eo.get("proposalId").is_some_and(|v| !v.is_null()) {
            by_proposal.push(e.clone());
        }
    }
    if truthy(out.get("snapshots")) {
        let Some(Value::Array(snaps)) = out.get("snapshots") else {
            return Err("TypeError: out.snapshots.filter is not a function".into());
        };
        let kept: Vec<Value> = snaps
            .iter()
            .filter(|x| {
                !snapshot_key(Some(x)).is_some_and(|k| used.contains(&k))
                    && !by_proposal.iter().any(|e| strict_eq(get(Some(x), "proposalId"), get(Some(e), "proposalId")) && n0(get(Some(x), "at")) <= n0(get(Some(e), "at")))
            })
            .cloned()
            .collect();
        out.insert("snapshots".into(), Value::Array(kept));
    }
    for (f, max) in [("chat", 40usize), ("log", 50), ("snapshots", 3)] {
        if let Some(Value::Array(a)) = out.get_mut(f)
            && a.len() > max
        {
            a.drain(..a.len() - max);
        }
    }
    let mut guard = 0;
    loop {
        if text_len(&jsjson::to_compact(&Value::Object(out.clone()))) <= COACH_NAMESPACE_MAX {
            break;
        }
        guard += 1;
        if guard > 60 {
            break;
        }
        let shift = |out: &mut Obj, f: &str, min: usize| -> bool {
            match out.get_mut(f) {
                Some(Value::Array(a)) if a.len() > min => {
                    a.remove(0);
                    true
                }
                _ => false,
            }
        };
        if !(shift(&mut out, "chat", 8) || shift(&mut out, "snapshots", 1) || shift(&mut out, "log", 1)) {
            break;
        }
    }
    Ok(Some(Value::Object(out)))
}

// ---- steps 3 and the entry point ------------------------------------------------------------

/// keepHeld (561).
fn keep_held(next: &mut Obj, now: f64) {
    let (mut del, was_map) = take_map(next, "deleted");
    if !was_map {
        return;
    }
    for &f in DEL_FIELDS {
        let Some(Value::Object(m)) = del.get_mut(f) else {
            continue;
        };
        for x in list(next.get(f)) {
            if x.is_null() {
                continue;
            }
            let k = del_key(f, x);
            let at = n0(m.get(&k));
            if at > 0.0 && at >= del_time(f, x) {
                m.insert(k, fval(-now.max(at + 1.0)));
            }
        }
    }
    put_back(next, "deleted", del, true);
}

/// `content(S)`: the document without its stamps and bookkeeping, as JSON text.
fn content(next: &Obj) -> Vec<u8> {
    fn strip(v: &Value) -> Value {
        match v {
            Value::Object(m) => Value::Object(m.iter().filter(|(k, _)| !BOOKKEEPING.contains(&k.as_str())).map(|(k, v)| (k.clone(), strip(v))).collect()),
            Value::Array(a) => Value::Array(a.iter().map(strip).collect()),
            v => v.clone(),
        }
    }
    jsjson::to_compact(&strip(&Value::Object(next.clone())))
}

pub struct Opts {
    pub over_read: bool,
    pub stamped: bool,
    pub now: Option<Value>,
}

/// stampPut (591). `report` is `opts.report` (mutated: `changed`); `Err` where JS throws.
pub fn stamp_put(cur: Option<&Value>, next: &mut Value, o: &Opts, report: &mut Option<&mut Value>) -> Result<(), String> {
    // `!next || typeof next !== 'object'`: returned as it is. An array is `typeof 'object'`, but
    // what JS sets on it (stamps) never shows in JSON, so it too comes back unchanged.
    let Value::Object(next) = next else {
        return Ok(());
    };
    let cur_obj: Option<&Obj> = if truthy(cur) { Some(as_map(cur).unwrap_or(empty())) } else { None };
    let now = match &o.now {
        None => super::pinned::now_ms(),
        Some(v) => num(Some(v)),
    };
    let now = if now.is_nan() { 0.0 } else { now };
    let t = now.max(cur_obj.map_or(0.0, highest_stamp_obj) + 1.0).max(highest_stamp_obj(next) + 1.0);
    let reset = n0(next.get("resetAt")) > n0(cur_obj.and_then(|c| c.get("resetAt")));
    let sent: Option<Obj> = as_map(next.get("edited")).cloned();
    let prev_own: Option<Obj> = cur_obj.and_then(|c| as_map(c.get("_unstamped"))).cloned();
    next.shift_remove("_unstamped");
    next.shift_remove("_prior");
    let mut chal_undef = false;
    if let (Some(cur), false) = (cur_obj, reset) {
        match merge_deletions(cur.get("deleted"), next.get("deleted")) {
            Some(d) => {
                next.insert("deleted".into(), d);
            }
            None => {
                next.shift_remove("deleted");
            }
        }
        let e = merge_edits(cur.get("edited"), next.get("edited"));
        let e = e.map(|mut e| {
            if let Value::Object(m) = &mut e {
                m.shift_remove("_wid");
                m.shift_remove("_wids");
            }
            e
        });
        match e {
            Some(Value::Object(m)) if !m.is_empty() => {
                next.insert("edited".into(), Value::Object(m));
            }
            _ => {
                next.shift_remove("edited");
            }
        }
        let report_on = !o.stamped && truthy(report.as_deref());
        let before = report_on.then(|| content(next));
        if !o.stamped {
            keep_unknown_obj(cur, next);
        }
        if !o.stamped && o.over_read {
            let fp = fingerprint(sent.as_ref());
            let own = as_map(cur.get("_unstamped")).filter(|u| matches!(u.get("fp"), Some(Value::String(s)) if *s == fp));
            stamp_unstamped(cur, next, sent.as_ref(), t, own);
            let fpv = Value::String(fp);
            if let Some(rec) = own_record(next, t, own, Some(&fpv)) {
                next.insert("_unstamped".into(), rec);
            }
        } else if let (Some(po), false) = (&prev_own, reset)
            && let Some(rec) = own_record(next, f64::NAN, Some(po), po.get("fp"))
        {
            next.insert("_unstamped".into(), rec);
        }
        if !o.stamped && is_map(next.get("coach")) && is_map(cur.get("coach")) {
            let merged = merge_coach(next.get("coach"), cur.get("coach"))?;
            if let Some(m) = merged {
                next.insert("coach".into(), m);
            }
        }
        if is_map(next.get("challenges")) && is_map(cur.get("challenges")) {
            match merge_challenges(next.get("challenges"), cur.get("challenges")) {
                Some(m) => {
                    next.insert("challenges".into(), m);
                }
                None => {
                    // `next.challenges = undefined`: no value in JSON, but the key is still there
                    // for notePrior's `k in next`.
                    next.shift_remove("challenges");
                    chal_undef = true;
                }
            }
        }
        if let Some(b) = before
            && content(next) != b
        {
            match report.as_deref_mut() {
                Some(Value::Object(r)) => {
                    r.insert("changed".into(), Value::Bool(true));
                }
                Some(Value::Array(_)) => {}
                _ => {
                    return Err("TypeError: Cannot create property 'changed' on a primitive".into());
                }
            }
        }
    }
    keep_held(next, t);
    if let (Some(cur), false) = (cur_obj, reset) {
        note_prior(cur, next, chal_undef);
    }
    Ok(())
}
