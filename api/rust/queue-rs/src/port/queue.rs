//! `api/queue.js`, function by function (each names its JS line). State is a `serde_json::Value` read the
//! way JS reads it: a missing key is `None`, a wrong type is whatever JS makes of it, and where JS throws
//! this returns `Err("TypeError: ...")`. Read `jsv.rs` first.
//!
//! One difference by design: `stateQueue` keeps its answer in a `WeakMap` keyed on the queue object. That
//! is only a cache (the JS compares everything it was built from), so each call here works it out again.
use super::date;
use super::jsv::{P, as_map, ge, get, gt, index, is_array, is_objecty, jstr, keys, le, lt, num, read, strict_eq, szero, truthy};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

type R<T> = Result<T, String>;

fn text(s: &str) -> Value {
    Value::String(s.to_owned())
}

/// `routineIdsOf` (`queue.js:44`).
fn routine_ids_of(w: P<'_>) -> Vec<&Value> {
    match get(w, "routineIds") {
        Some(Value::Array(a)) => a.iter().collect(),
        _ => get(w, "routineId").filter(|v| truthy(Some(v))).into_iter().collect(),
    }
}

/// `namesRoutine` (`queue.js:49`): the name is looked for at a ' + ' boundary, never split out.
fn names_routine(w: P, name: P) -> bool {
    if !truthy(name) {
        return false;
    }
    let n = if truthy(get(w, "name")) { jstr(get(w, "name")) } else { String::new() };
    let nm = jstr(name);
    (matches!(name, Some(Value::String(_))) && n == nm) || n.starts_with(&format!("{nm} + ")) || n.ends_with(&format!(" + {nm}")) || n.contains(&format!(" + {nm} + "))
}

/// The workouts, as `for (const w of S.workouts || [])` walks them: an array's elements, nothing for a
/// falsy value or a string (its characters have no workout fields), a TypeError for the rest.
fn workouts(s: P<'_>) -> R<Vec<P<'_>>> {
    match get(s, "workouts") {
        Some(Value::Array(a)) => Ok(a.iter().map(Some).collect()),
        v if !truthy(v) || matches!(v, Some(Value::String(_))) => Ok(vec![]),
        _ => Err("TypeError: S.workouts is not iterable".into()),
    }
}
/// `(S.routines || []).map(...)`: the routines, `Err` for a truthy value that is no array.
fn routines(s: P<'_>) -> R<&[Value]> {
    match get(s, "routines") {
        Some(Value::Array(a)) => Ok(a),
        v if !truthy(v) => Ok(&[]),
        _ => Err("TypeError: (routines || []).map is not a function".into()),
    }
}
fn routine_id(r: &Value) -> P<'_> {
    get(Some(r), "id")
}

/// What `stateQueue` works out (`queue.js:76`): the queue of a state with the ids of its routines.
pub struct Queue {
    ids: Vec<Value>,
    keys: Vec<String>,
    starts_on: String,
    want: HashSet<String>,
    names: HashMap<String, Option<Value>>,
}
pub struct Entry {
    known: HashSet<String>,
    queue: Option<Queue>,
}

/// `stateQueue` (`queue.js:76`).
pub fn state_queue(s: P) -> R<Option<Entry>> {
    let Some(Value::Object(q)) = read(s, "queue")? else { return Ok(None) };
    let Some(Value::Array(qids)) = q.get("ids") else { return Ok(None) };
    if q.get("strict") == Some(&Value::Bool(true)) && !gt(q.get("since"), Some(&Value::from(0))) {
        return Ok(None); // a strict pass with no clock, as in the frontend
    }
    let routines = routines(s)?;
    let tz = get(get(s, "reminder"), "tz");
    let known: HashSet<String> = routines.iter().filter_map(|r| szero(routine_id(r))).collect();
    let starts_on = match q.get("startsOn") {
        Some(Value::String(v)) => Some(v.clone()),
        _ if gt(q.get("since"), Some(&Value::from(0))) => Some(date::day_in(since_ms(q.get("since"))?, tz)?),
        _ => None,
    };
    // First valid occurrence of each id, the same normalization as the frontend's queueOf. An object is
    // never in `known` (two parsed objects are two references), so only plain values get through.
    let (mut ids, mut keys, mut want) = (vec![], vec![], HashSet::new());
    for id in qids {
        if let Some(k) = szero(Some(id)).filter(|k| known.contains(k) && want.insert(k.clone())) {
            ids.push(id.clone());
            keys.push(k);
        }
    }
    let mut names = HashMap::new();
    for r in routines {
        if let Some(k) = szero(routine_id(r)).filter(|k| want.contains(k)) {
            names.entry(k).or_insert_with(|| get(Some(r), "name").cloned());
        }
    }
    let queue = (!ids.is_empty() && starts_on.as_ref().is_some_and(|d| !d.is_empty())).then(|| Queue { ids, keys, starts_on: starts_on.unwrap_or_default(), want, names });
    Ok(Some(Entry { known, queue }))
}
/// `new Date(since)` for a `since` above 0: a number or `true` is a time value. A string is handed to
/// `Date.parse` by JS, which for the long digit strings a client might write gives Invalid Date (a throw
/// below); a short one ("5") parses as a year.
/// shortcut: a string or array `since` is refused as Invalid Date; upgrade if a client ever writes one on purpose.
fn since_ms(v: P) -> R<f64> {
    match v {
        Some(Value::Bool(true)) => Ok(1.0),
        Some(Value::Number(_)) => Ok(num(v)),
        _ => Err("RangeError: Invalid time value".into()),
    }
}
/// `queueOf` (`queue.js:117`).
pub fn queue_of(s: P) -> R<Option<Queue>> {
    Ok(state_queue(s)?.and_then(|e| e.queue))
}

/// `doneIds` (`queue.js:106`): the sessions that count as done as of `today`, in one pass over the workouts.
fn done_ids(s: P, q: &Queue, today: P) -> R<HashSet<String>> {
    let queue = get(s, "queue");
    let (since, strict) = (get(queue, "since"), get(queue, "strict") == Some(&Value::Bool(true)));
    let zero = Value::from(0);
    let (starts_on, mut done) = (text(&q.starts_on), HashSet::new());
    for w in workouts(s)? {
        if done.len() == q.want.len() {
            break;
        }
        let start = get(w, "start").filter(|v| !v.is_null()).unwrap_or(&zero);
        let by_clock = gt(since, Some(&zero)) && ge(Some(start), since);
        let d = text(&if truthy(get(w, "d")) { jstr(get(w, "d")) } else { String::new() });
        let by_name = !strict && ge(Some(&d), Some(&starts_on)) && le(Some(&d), today);
        if !by_clock && !by_name {
            continue;
        }
        for id in routine_ids_of(w) {
            let Some(k) = szero(Some(id)).filter(|k| q.want.contains(k) && !done.contains(k)) else { continue };
            if by_clock || names_routine(w, q.names.get(&k).and_then(Option::as_ref)) {
                done.insert(k);
            }
        }
    }
    Ok(done)
}

/// `dayPick` (`queue.js:127`): the ids of a date's pick, in pick order; none for no pick and for 'rest'.
/// `key` is the property name `iso` makes.
pub fn day_pick_ids(s: P, key: &str) -> Vec<String> {
    let (plan, plan_ids) = (get(s, "dayPlan"), get(s, "dayPlanIds"));
    let ov = if is_objecty(plan) { index(plan, key) } else { None };
    let Some(Value::String(ov)) = ov.as_deref() else { return vec![] };
    if ov.is_empty() || ov == "rest" {
        return vec![];
    }
    let raw = if is_objecty(plan_ids) { index(plan_ids, key) } else { None };
    if let Some(Value::Array(raw)) = raw.as_deref()
        && raw.first() == Some(&Value::String(ov.clone()))
    {
        let (mut ids, mut seen): (Vec<String>, HashSet<&String>) = (vec![], HashSet::new());
        for x in raw {
            if let Value::String(x) = x
                && !x.is_empty()
                && x != "rest"
                && seen.insert(x)
            {
                ids.push(x.clone());
            }
        }
        if ids.len() > 1 {
            return ids;
        }
    }
    vec![ov.clone()]
}

/// `queueNext` (`queue.js:140`): the first not-done session once `startsOn` is reached, unless pins say otherwise.
fn queue_next(s: P, iso: P) -> R<Option<Value>> {
    let Some(q) = queue_of(s)? else { return Ok(None) };
    if lt(iso, Some(&text(&q.starts_on))) {
        return Ok(None);
    }
    let done = done_ids(s, &q, iso)?;
    let remaining: Vec<usize> = (0..q.ids.len()).filter(|i| !done.contains(&q.keys[*i])).collect();
    let open: HashSet<&String> = remaining.iter().map(|i| &q.keys[*i]).collect();
    // Every queue session of a date's pick is pinned there, a combined pick's too (dayPick).
    let plan = get(s, "dayPlan");
    let dates: Vec<String> = match plan {
        Some(Value::Object(m)) => keys(m),
        Some(Value::Array(a)) => (0..a.len()).map(|i| i.to_string()).collect(),
        _ => vec![],
    };
    let mut pins: Vec<(String, String)> = vec![];
    for d in dates {
        if ge(Some(&text(&d)), iso) {
            for id in day_pick_ids(s, &d) {
                if open.contains(&format!("s{id}")) {
                    pins.push((d.clone(), id));
                }
            }
        }
    }
    if let Some((_, id)) = pins.iter().find(|(d, _)| strict_eq(Some(&text(d)), iso)) {
        return Ok(Some(text(id)));
    }
    let pinned: HashSet<String> = pins.into_iter().map(|(_, id)| format!("s{id}")).collect();
    Ok(remaining.into_iter().find(|i| !pinned.contains(&q.keys[*i])).map(|i| q.ids[i].clone()))
}

/// `pinState` (`queue.js:168`): what a per-date override pointing at `id` on `iso` means for the queue
/// (`open`, `done`, or none). `today` is as the caller has it: pass `default_today(s)` for an argument left out.
pub fn pin_state(s: P, id: P, today: P, iso: P) -> R<Option<&'static str>> {
    let Some(q) = queue_of(s)? else { return Ok(None) };
    let key = szero(id);
    if !truthy(id) || !key.as_ref().is_some_and(|k| q.keys.contains(k)) {
        return Ok(None);
    }
    if !done_ids(s, &q, today)?.contains(&key.unwrap_or_default()) {
        return Ok(Some("open"));
    }
    if !truthy(iso) || lt(iso, today) {
        return Ok(Some("done"));
    }
    let ws = match get(s, "weekStart") {
        Some(Value::Number(n)) if n.as_f64() == Some(0.0) => 0,
        Some(Value::Number(n)) if n.as_f64() == Some(6.0) => 6,
        _ => 1,
    };
    let from = text(&date::week_start_on(&jstr(iso), ws));
    for w in workouts(s)? {
        let d = text(&if truthy(get(w, "d")) { jstr(get(w, "d")) } else { String::new() });
        if ge(Some(&d), Some(&from)) && le(Some(&d), iso) && routine_ids_of(w).iter().any(|r| szero(Some(r)) == szero(id)) {
            return Ok(Some("done"));
        }
    }
    Ok(Some("open"))
}
/// The default of `today` in `pinState` and `effectiveRoutineId`: `dayIn(Date.now(), S.reminder?.tz)`.
pub fn default_today(s: P) -> R<String> {
    date::day_in(super::pinned::now_ms(), get(read(s, "reminder")?, "tz"))
}

/// `loopIds` (`queue.js:203`): the routines of the loop the app runs, in sequence order, once each.
pub fn loop_ids(s: P) -> R<Vec<String>> {
    let r = get(s, "rotation");
    let (Some(r), true, true) = (as_map(r), truthy(get(r, "id")), is_array(get(r, "sequence"))) else { return Ok(vec![]) };
    let in_charge = if queue_of(s)?.is_some() { strict_eq(get(get(s, "queue"), "rotationId"), r.get("id")) } else { strict_eq(get(s, "scheduleMode"), Some(&text("rotation"))) };
    let (mut out, mut seen): (Vec<String>, HashSet<&String>) = (vec![], HashSet::new());
    if let (true, Some(Value::Array(seq))) = (in_charge, r.get("sequence")) {
        for x in seq {
            if let Value::String(x) = x
                && x != "rest"
                && seen.insert(x)
            {
                out.push(x.clone());
            }
        }
    }
    Ok(out)
}

/// `S.routines?.some(r => r?.id === id)`.
fn routines_some(s: P, id: P) -> R<bool> {
    match get(s, "routines") {
        None | Some(Value::Null) => Ok(false),
        Some(Value::Array(a)) => Ok(a.iter().any(|r| strict_eq(routine_id(r), id))),
        _ => Err("TypeError: S.routines.some is not a function".into()),
    }
}

/// `effectiveRoutineId` (`queue.js:210`): the routine a date trains, `None` for none. `today` is as the
/// caller has it, and `None` stands for an argument left out (the default is worked out here, first).
pub fn effective_routine_id(s: P, iso: P, today: P) -> R<Option<Value>> {
    let default;
    let today = match today {
        Some(t) => Some(t),
        None => {
            default = text(&default_today(s)?);
            Some(&default)
        }
    };
    let key = jstr(iso);
    let ov = index(read(s, "dayPlan")?, &key);
    let ov = ov.as_deref();
    if ov == Some(&text("rest")) {
        return Ok(None);
    }
    // A combined pick: its first routine still there and not a fulfilled pin.
    let pick = day_pick_ids(s, &key);
    if pick.len() > 1 {
        for id in pick {
            let id = text(&id);
            if routines_some(s, Some(&id))? && pin_state(s, Some(&id), today, iso)? != Some("done") {
                return Ok(Some(id));
            }
        }
    }
    let pin = pin_state(s, ov, today, iso)?;
    if pin == Some("open") {
        return Ok(ov.cloned());
    }
    if pin.is_none() && truthy(ov) && routines_some(s, ov)? {
        return Ok(ov.cloned());
    }
    if let Some(q) = queue_next(s, iso)?.filter(|q| truthy(Some(q))) {
        return Ok(Some(q));
    }
    let wd = date::weekday(&jstr(iso)).map_or("NaN".to_string(), |d| d.to_string());
    // The planner's weekday pointers stay hidden on a live queue day even when it has no session for
    // it (every remaining one pinned to another day): those sessions have their days.
    let live = queue_live_on(s, iso)?;
    let day = index(get(s, "week"), &wd);
    let list: Vec<&Value> = match day.as_deref() {
        Some(Value::Array(a)) => a.iter().collect(),
        Some(v) if truthy(Some(v)) => vec![v],
        _ => vec![],
    };
    if list.is_empty() {
        return Ok(None);
    }
    let sq = state_queue(s)?;
    let own;
    let known = match &sq {
        Some(e) => &e.known,
        None => {
            own = routines(s)?.iter().filter_map(|r| szero(routine_id(r))).collect::<HashSet<_>>();
            &own
        }
    };
    // A live queue has its known ids in `want`, and only known ids are looked up in it.
    let queued = if live { sq.as_ref().and_then(|e| e.queue.as_ref()).map(|q| &q.want) } else { None };
    let in_loop: HashSet<String> = loop_ids(s)?.into_iter().map(|id| format!("s{id}")).collect();
    let found = list.into_iter().find(|id| {
        let k = szero(Some(id));
        k.as_ref().is_some_and(|k| known.contains(k) && !in_loop.contains(k) && !queued.is_some_and(|w| w.contains(k)))
    });
    Ok(found.filter(|v| truthy(Some(v))).cloned())
}

/// `queueLiveOn` (`queue.js:240`): is `iso` a day the queue speaks for, with sessions still to do?
pub fn queue_live_on(s: P, iso: P) -> R<bool> {
    let Some(q) = queue_of(s)? else { return Ok(false) };
    if lt(iso, Some(&text(&q.starts_on))) {
        return Ok(false);
    }
    let done = done_ids(s, &q, iso)?;
    Ok(q.keys.iter().any(|k| !done.contains(k)))
}
