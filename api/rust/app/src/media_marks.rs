//! `uploads/<key>/.gc.json`, kept in step with every state write (media.js `noteState` :556,
//! HANDOFF-rust-plan.md 12.7.5). The marks say when each stored file was last seen leaving the
//! state; Node's sweep deletes a file whose mark is older than the grace period, so a write that
//! references a file again must drop its mark, or a swap back to Node loses the photo.
//! Runs inside `with_state`'s user lock, after the rename. M1 adds the rest of media.
use std::collections::HashSet;
use std::path::Path;
use std::sync::OnceLock;

use serde_json::{Map, Value};

use crate::core::Shared;
use crate::durable;

/// media.js `mediaLimits().enabled`: `MEDIA_UPLOADS` not matching `/^(0|false|no|off)$/i`.
fn media_on() -> bool {
    static ON: OnceLock<bool> = OnceLock::new();
    *ON.get_or_init(|| {
        let v = std::env::var("MEDIA_UPLOADS").unwrap_or_default();
        !["0", "false", "no", "off"].iter().any(|o| v.trim().eq_ignore_ascii_case(o))
    })
}

/// media.js HASH_RE `/^[0-9a-f]{64}$/`
fn is_hash(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

/// media.js FILE_RE `/^([0-9a-f]{64})\.(jpg|png|webp|gif|mp4|mov|webm|wav)$/` -> the hash.
fn stored_hash(name: &str) -> Option<&str> {
    let (h, ext) = name.split_once('.')?;
    (is_hash(h) && ["jpg", "png", "webp", "gif", "mp4", "mov", "webm", "wav"].contains(&ext)).then_some(h)
}

fn is_obj(v: Option<&Value>) -> bool {
    matches!(v, Some(Value::Object(_)))
}

fn arr(v: Option<&Value>) -> &[Value] {
    v.and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

/// media.js `referencedHashes(state)` (:310): every blob hash the state refers to, deliberately loose.
pub fn referenced_hashes(state: &Value) -> HashSet<String> {
    let mut out = HashSet::new();
    let Some(s) = state.as_object() else { return out };
    // `add(r)`: an object (arrays too, which never carry `hash` in JSON) with a well-formed string hash
    let mut add = |r: Option<&Value>| {
        if let Some(h) = r.and_then(|r| r.get("hash")).and_then(Value::as_str).filter(|h| is_hash(h)) {
            out.insert(h.to_owned());
        }
    };
    let mut refs = |m: &Value| {
        add(Some(m));
        add(m.get("poster"));
    };
    for c in arr(s.get("customEx")) {
        if is_obj(Some(c)) && is_obj(c.get("media")) {
            refs(&c["media"]);
        }
    }
    for w in arr(s.get("workouts")) {
        if is_obj(Some(w)) {
            arr(w.get("media")).iter().filter(|m| m.is_object()).for_each(&mut refs);
        }
    }
    for w in arr(s.get("workouts")) {
        if !is_obj(Some(w)) {
            continue;
        }
        for e in arr(w.get("entries")).iter().filter(|e| e.is_object()) {
            for st in arr(e.get("sets")).iter().filter(|st| st.is_object()) {
                arr(st.get("media")).iter().filter(|m| m.is_object()).for_each(&mut refs);
            }
        }
    }
    if let Some(Value::Object(dp)) = s.get("dayPhotos") {
        dp.values().filter_map(m_of).for_each(&mut refs);
    }
    arr(s.get("sounds")).iter().filter_map(m_of).for_each(&mut refs);
    if let Some(Value::Object(em)) = s.get("exMedia") {
        em.values().filter_map(m_of).for_each(&mut refs);
    }
    if let Some(m) = s.get("avatar").and_then(m_of) {
        refs(m);
    }
    out
}

/// `isObj(e) && isObj(e.m)` -> `e.m`
fn m_of(e: &Value) -> Option<&Value> {
    e.as_object()?.get("m").filter(|m| m.is_object())
}

/// media.js `entry(uid)` without the cache: the stored hashes in readdir order (libuv sorts by
/// name), files only, not empty, the first file of a hash wins.
fn stored_hashes(dir: &Path) -> Vec<String> {
    let Ok(rd) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut names: Vec<(String, std::fs::DirEntry)> = rd.filter_map(Result::ok).filter_map(|d| Some((d.file_name().into_string().ok()?, d))).collect();
    names.sort_by(|a, b| a.0.cmp(&b.0));
    let mut out: Vec<String> = Vec::new();
    for (name, d) in names {
        let Some(h) = stored_hash(&name) else { continue };
        if !d.file_type().is_ok_and(|t| t.is_file()) || out.iter().any(|x| x == h) {
            continue;
        }
        if std::fs::metadata(d.path()).is_ok_and(|m| m.len() > 0) {
            out.push(h.to_owned());
        }
    }
    out
}

/// media.js `readMarks`: unreadable or not a plain object = no marks; keeps hash keys with numbers.
fn read_marks(file: &Path) -> Map<String, Value> {
    let Ok(bytes) = std::fs::read(file) else { return Map::new() };
    match jsjson::parse(&bytes, crate::db_mirror::FILE_DEPTH) {
        Ok(Value::Object(m)) => m.into_iter().filter(|(h, t)| is_hash(h) && t.as_f64().is_some_and(f64::is_finite)).collect(),
        _ => Map::new(),
    }
}

/// media.js `reconcile`: a referenced hash loses its mark, an unreferenced one without a mark gets
/// `t`, marks of files that are gone are dropped. Whether anything changed.
fn reconcile(hashes: &[String], refs: &HashSet<String>, marks: &mut Map<String, Value>, t: f64) -> bool {
    let mut changed = false;
    for h in hashes {
        if refs.contains(h) {
            if marks.shift_remove(h).is_some() {
                changed = true;
            }
        } else if !marks.contains_key(h) {
            marks.insert(h.clone(), Value::from(t as u64));
            changed = true;
        }
    }
    let before = marks.len();
    marks.retain(|h, _| hashes.contains(h));
    changed || marks.len() != before
}

/// media.js `writeMarks`: durable, 0600; on error the `.tmp` is removed.
fn write_marks(file: &Path, marks: Map<String, Value>) -> std::io::Result<()> {
    durable::write(file, &jsjson::to_compact(&Value::Object(marks)), Some(0o600)).inspect_err(|_| {
        let _ = std::fs::remove_file(file.with_extension("json.tmp"));
    })
}

/// server.js `MEDIA.noteState(uid, state)` after a state write. Best effort: an error is logged
/// and never changes the answer (the state is already saved).
pub fn note(sh: &Shared, key: &str, doc: &Value) {
    if !media_on() {
        return;
    }
    let dir = sh.cfg.data.join("uploads").join(key);
    if !dir.exists() {
        return;
    }
    let hashes = stored_hashes(&dir);
    if hashes.is_empty() {
        return;
    }
    let file = dir.join(".gc.json");
    let mut marks = read_marks(&file);
    if reconcile(&hashes, &referenced_hashes(doc), &mut marks, crate::rate_limit::now_ms())
        && let Err(e) = write_marks(&file, marks)
    {
        eprintln!("media noteState {e}");
    }
}

#[cfg(test)]
#[allow(clippy::disallowed_methods)] // tests write their fixtures
mod tests {
    use super::*;
    use serde_json::json;

    /// The fixture both media.js and the frontend's media-refs.js are pinned to.
    #[test]
    fn referenced_hashes_matches_the_shared_fixture() {
        let raw = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../../test/fixtures/media-refs.json")).unwrap();
        let f = jsjson::parse(&raw, 100).unwrap();
        let cases = f["referencedHashes"].as_array().unwrap();
        assert!(cases.len() > 30);
        for c in cases {
            let mut got: Vec<String> = referenced_hashes(&c["state"]).into_iter().collect();
            got.sort();
            let want: Vec<String> = c["expect"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().to_owned()).collect();
            let mut want_sorted = want.clone();
            want_sorted.sort();
            assert_eq!(got, want_sorted, "{}", c["name"]);
        }
    }

    #[test]
    fn note_sets_drops_and_forgets_marks() {
        let d = crate::durable::test_util::scratch("marks");
        let sh = Shared::new(crate::env::Config::for_data(&d));
        let up = d.join("uploads").join("u1");
        std::fs::create_dir_all(&up).unwrap();
        let (a, b) = ("a".repeat(64), "b".repeat(64));
        std::fs::write(up.join(format!("{a}.jpg")), b"x").unwrap();
        std::fs::write(up.join(format!("{b}.png")), b"x").unwrap();
        std::fs::write(up.join(format!("{}.jpg", "c".repeat(64))), b"").unwrap(); // empty: not stored
        let gc = up.join(".gc.json");
        let stale = "d".repeat(64);
        std::fs::write(&gc, format!(r#"{{"{stale}":1,"nothash":2,"{a}":"x"}}"#)).unwrap();
        note(&sh, "u1", &json!({"customEx": [{"media": {"hash": a, "poster": {"hash": "nope"}}}]}));
        let m = read_marks(&gc);
        assert_eq!(m.keys().collect::<Vec<_>>(), vec![&b], "a referenced, d gone, b marked");
        let t = m[&b].as_f64().unwrap();
        assert!(t > 1.7e12 && t.fract() == 0.0);
        // b referenced again: its mark goes
        note(&sh, "u1", &json!({"avatar": {"m": {"hash": b}}}));
        assert_eq!(read_marks(&gc).keys().collect::<Vec<_>>(), vec![&a]);
        // nothing changes: the file is not rewritten
        let before = std::fs::read(&gc).unwrap();
        note(&sh, "u1", &json!({"avatar": {"m": {"hash": b}}}));
        assert_eq!(std::fs::read(&gc).unwrap(), before);
        assert!(!up.join(".gc.json.tmp").exists());
        // no uploads dir: nothing happens
        note(&sh, "u2", &json!({}));
        assert!(!d.join("uploads").join("u2").exists());
        std::fs::remove_dir_all(d).unwrap();
    }
}
