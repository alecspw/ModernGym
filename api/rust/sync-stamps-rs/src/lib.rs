//! JS bindings for `sync-stamps.js`: generated from the signatures in `port.rs` by rust-anything.
//! Regenerate with `rust-anything refresh` after changing them.

use napi_derive::napi;

pub mod js;
pub mod port;
pub mod wire;

#[allow(unused_imports)]
use serde_json::Value;

/// mimalloc: faster than the system allocator per call, and batches on all cores do not
/// serialize on it.
#[cfg(feature = "global-allocator")]
#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

pub mod utf16;

fn panic_message(payload: &(dyn std::any::Any + Send)) -> String {
    payload.downcast_ref::<&str>().map(|s| (*s).to_string()).or_else(|| payload.downcast_ref::<String>().cloned()).unwrap_or_else(|| "unknown panic".into())
}

#[allow(dead_code)]
fn run<T>(f: impl FnOnce() -> Result<T, String>) -> napi::Result<T> {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)) {
        Ok(result) => result.map_err(napi::Error::from_reason),
        Err(payload) => Err(napi::Error::from_reason(format!("Rust panic: {}", panic_message(&*payload)))),
    }
}

/// `mergeDeletions`.
#[napi(js_name = "mergeDeletions")]
pub fn merge_deletions(a: String, b: String) -> napi::Result<String> {
    crate::run(move || {
        let a = crate::js::from_json(&a)?;
        let b = crate::js::from_json(&b)?;
        let out = port::merge_deletions(a, b)?;
        crate::js::to_json(&out)
    })
}

/// `mergeEdits`.
#[napi(js_name = "mergeEdits")]
pub fn merge_edits(a: String, b: String) -> napi::Result<String> {
    crate::run(move || {
        let a = crate::js::from_json(&a)?;
        let b = crate::js::from_json(&b)?;
        let out = port::merge_edits(a, b)?;
        crate::js::to_json(&out)
    })
}

/// `highestStamp`.
#[napi(js_name = "highestStamp")]
pub fn highest_stamp(s: String) -> napi::Result<String> {
    crate::run(move || {
        let s = crate::js::from_json(&s)?;
        let out = port::highest_stamp(s)?;
        crate::js::to_json(&out)
    })
}

/// `stampEntry`.
#[napi(js_name = "stampEntry")]
pub fn stamp_entry(old: String, x: String, now: String) -> napi::Result<String> {
    crate::run(move || {
        let old = crate::js::from_json(&old)?;
        let mut x = crate::js::from_json(&x)?;
        let now = crate::js::from_json(&now)?;
        let (ret, error): (serde_json::Value, Option<String>) = match port::stamp_entry(old, &mut x, now) {
            Ok(out) => (serde_json::to_value(&out).map_err(|e| e.to_string())?, None),
            Err(e) => (crate::js::undefined(), Some(e)),
        };
        let mut after = serde_json::Map::new();
        after.insert("1".to_string(), serde_json::to_value(&x).map_err(|e| e.to_string())?);
        crate::js::to_json(&serde_json::json!({ "ret": ret, "after": after, "error": error, "stdout": String::new() }))
    })
}

/// `cleanChallenges`.
#[napi(js_name = "cleanChallenges")]
pub fn clean_challenges(v: String) -> napi::Result<String> {
    crate::run(move || {
        let v = crate::js::from_json(&v)?;
        let out = port::clean_challenges(v)?;
        crate::js::to_json(&out)
    })
}

/// `mergeChallenges`.
#[napi(js_name = "mergeChallenges")]
pub fn merge_challenges(a: String, b: String) -> napi::Result<String> {
    crate::run(move || {
        let a = crate::js::from_json(&a)?;
        let b = crate::js::from_json(&b)?;
        let out = port::merge_challenges(a, b)?;
        crate::js::to_json(&out)
    })
}

/// `snapshotKey`.
#[napi(js_name = "snapshotKey")]
pub fn snapshot_key(x: String) -> napi::Result<String> {
    crate::run(move || {
        let x = crate::js::from_json(&x)?;
        let out = port::snapshot_key(x)?;
        crate::js::to_json(&out)
    })
}

/// `mergeCoach`.
#[napi(js_name = "mergeCoach")]
pub fn merge_coach(win: String, other: String) -> napi::Result<String> {
    crate::run(move || {
        let win = crate::js::from_json(&win)?;
        let other = crate::js::from_json(&other)?;
        let out = port::merge_coach(win, other)?;
        crate::js::to_json(&out)
    })
}

/// `orderMoved`.
#[napi(js_name = "orderMoved")]
pub fn order_moved(a: String, b: String) -> napi::Result<String> {
    crate::run(move || {
        let a = crate::js::from_json(&a)?;
        let b = crate::js::from_json(&b)?;
        let out = port::order_moved(a, b)?;
        crate::js::to_json(&out)
    })
}

/// `keepUnknown`.
#[napi(js_name = "keepUnknown")]
pub fn keep_unknown(cur: String, next: String) -> napi::Result<String> {
    crate::run(move || {
        let cur = crate::js::from_json(&cur)?;
        let mut next = crate::js::from_json(&next)?;
        let (ret, error): (serde_json::Value, Option<String>) = match port::keep_unknown(cur, &mut next) {
            Ok(out) => (serde_json::to_value(&out).map_err(|e| e.to_string())?, None),
            Err(e) => (crate::js::undefined(), Some(e)),
        };
        let mut after = serde_json::Map::new();
        after.insert("1".to_string(), serde_json::to_value(&next).map_err(|e| e.to_string())?);
        crate::js::to_json(&serde_json::json!({ "ret": ret, "after": after, "error": error, "stdout": String::new() }))
    })
}

/// `stampPut`.
#[napi(js_name = "stampPut")]
pub fn stamp_put(cur: String, next: String, arg2: String) -> napi::Result<String> {
    crate::run(move || {
        let cur = crate::js::from_json(&cur)?;
        let mut next = crate::js::from_json(&next)?;
        let mut arg2 = crate::js::from_json(&arg2)?;
        let (ret, error): (serde_json::Value, Option<String>) = match port::stamp_put(cur, &mut next, &mut arg2) {
            Ok(out) => (serde_json::to_value(&out).map_err(|e| e.to_string())?, None),
            Err(e) => (crate::js::undefined(), Some(e)),
        };
        let mut after = serde_json::Map::new();
        after.insert("1".to_string(), serde_json::to_value(&next).map_err(|e| e.to_string())?);
        after.insert("2".to_string(), serde_json::to_value(&arg2).map_err(|e| e.to_string())?);
        crate::js::to_json(&serde_json::json!({ "ret": ret, "after": after, "error": error, "stdout": String::new() }))
    })
}

// ---- the binary wire ------------------------------------------------------------------------

type WireBuffers = (napi::bindgen_prelude::Uint8Array, napi::bindgen_prelude::Uint8Array, napi::bindgen_prelude::Uint32Array);

thread_local! {
    static WIRE: std::cell::RefCell<Option<WireBuffers>> = const { std::cell::RefCell::new(None) };
    static PENDING: std::cell::RefCell<Vec<u8>> = const { std::cell::RefCell::new(Vec::new()) };
    static SCRATCH: std::cell::RefCell<Vec<u8>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// Registers the argument, result and argument-length buffers `index.cjs` uses.
#[napi(js_name = "rustAnythingWireInit")]
pub fn rust_anything_wire_init(input: napi::bindgen_prelude::Uint8Array, output: napi::bindgen_prelude::Uint8Array, mut len: napi::bindgen_prelude::Uint32Array) {
    WIRE.with(|w| {
        let mut w = w.borrow_mut();
        if let Some((_, _, old)) = w.as_mut() {
            // SAFETY: the call is synchronous; JS does not touch `wLen` until it returns.
            let old = unsafe { old.as_mut() };
            if let Some(owner) = old.get_mut(1) {
                *owner = 0;
            }
        }
        // SAFETY: the call is synchronous; JS does not touch `wLen` until it returns.
        if let Some(owner) = unsafe { len.as_mut() }.get_mut(1) {
            *owner = 1;
        }
        *w = Some((input, output, len));
    });
}

/// Copies a result that did not fit into the (now larger) result buffer.
#[napi(js_name = "rustAnythingWireFlush")]
pub fn rust_anything_wire_flush() -> f64 {
    let bytes = PENDING.with(|p| std::mem::take(&mut *p.borrow_mut()));
    WIRE.with(|w| {
        let mut w = w.borrow_mut();
        let Some((_, output, _)) = w.as_mut() else {
            return -1.0;
        };
        // SAFETY: the call is synchronous; JS does not touch `output` until it returns.
        let out = unsafe { output.as_mut() };
        let n = bytes.len().min(out.len());
        out[..n].copy_from_slice(&bytes[..n]);
        n as f64
    })
}

/// Reads the argument bytes (`wLen[0]` of them), runs `f`, and writes its result; a negative
/// return is the size of a result that did not fit, kept for `rustAnythingWireFlush`.
fn wire_io(f: impl FnOnce(&mut wire::Reader, &mut wire::Writer) -> Result<(), String>) -> napi::Result<f64> {
    WIRE.with(|cell| {
        let mut guard = cell.borrow_mut();
        let Some((input, output, len)) = guard.as_mut() else {
            return Err(napi::Error::from_reason("rust-anything: the wire buffers are not registered"));
        };
        let len = (len.first().copied().unwrap_or(0) as usize).min(input.len());
        let mut w = wire::Writer(SCRATCH.with(|s| std::mem::take(&mut *s.borrow_mut())));
        w.0.clear();
        let result = run(|| f(&mut wire::Reader::new(&input[..len]), &mut w));
        let keep = |w: wire::Writer| SCRATCH.with(|s| *s.borrow_mut() = w.0);
        match result {
            // A result of another shape than the TS type: JS runs the call through JSON.
            Err(e) if e.reason.starts_with(wire::MISMATCH) => {
                keep(w);
                return Ok(f64::NAN);
            }
            Err(e) => {
                keep(w);
                let mut m = wire::Writer::default();
                m.string16(&e.reason);
                // SAFETY: the call is synchronous; JS does not touch `output` until it returns.
                let out = unsafe { output.as_mut() };
                if m.0.len() > out.len() {
                    return Err(e);
                }
                out[..m.0.len()].copy_from_slice(&m.0);
                return Ok(f64::INFINITY);
            }
            Ok(()) => {}
        }
        // SAFETY: the call is synchronous; JS does not touch `output` until it returns.
        let out = unsafe { output.as_mut() };
        let n = w.0.len();
        if n > out.len() {
            PENDING.with(|p| *p.borrow_mut() = w.0);
            return Ok(-(n as f64));
        }
        out[..n].copy_from_slice(&w.0);
        keep(w);
        Ok(n as f64)
    })
}

static S_MERGE_DELETIONS_0: wire::Schema = wire::Schema::Dyn;
static S_MERGE_DELETIONS_1: wire::Schema = wire::Schema::Dyn;
static S_MERGE_DELETIONS_OUT: wire::Schema = wire::Schema::Dyn;

/// `mergeDeletions` over the binary wire.
#[napi(js_name = "mergeDeletionsWire")]
pub fn merge_deletions_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let a: serde_json::Value = wire::read_value(r, &S_MERGE_DELETIONS_0)?;
        let b: serde_json::Value = wire::read_value(r, &S_MERGE_DELETIONS_1)?;
        let out = &port::merge_deletions(a, b)?;
        wire::write_value(w, out, &S_MERGE_DELETIONS_OUT)?;
        Ok(())
    })
}

static S_MERGE_EDITS_0: wire::Schema = wire::Schema::Dyn;
static S_MERGE_EDITS_1: wire::Schema = wire::Schema::Dyn;
static S_MERGE_EDITS_OUT: wire::Schema = wire::Schema::Dyn;

/// `mergeEdits` over the binary wire.
#[napi(js_name = "mergeEditsWire")]
pub fn merge_edits_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let a: serde_json::Value = wire::read_value(r, &S_MERGE_EDITS_0)?;
        let b: serde_json::Value = wire::read_value(r, &S_MERGE_EDITS_1)?;
        let out = &port::merge_edits(a, b)?;
        wire::write_value(w, out, &S_MERGE_EDITS_OUT)?;
        Ok(())
    })
}

static S_HIGHEST_STAMP_0: wire::Schema = wire::Schema::Dyn;
static S_HIGHEST_STAMP_OUT: wire::Schema = wire::Schema::Dyn;

/// `highestStamp` over the binary wire.
#[napi(js_name = "highestStampWire")]
pub fn highest_stamp_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let s: serde_json::Value = wire::read_value(r, &S_HIGHEST_STAMP_0)?;
        let out = &port::highest_stamp(s)?;
        wire::write_value(w, out, &S_HIGHEST_STAMP_OUT)?;
        Ok(())
    })
}

static S_CLEAN_CHALLENGES_0: wire::Schema = wire::Schema::Dyn;
static S_CLEAN_CHALLENGES_OUT: wire::Schema = wire::Schema::Dyn;

/// `cleanChallenges` over the binary wire.
#[napi(js_name = "cleanChallengesWire")]
pub fn clean_challenges_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let v: serde_json::Value = wire::read_value(r, &S_CLEAN_CHALLENGES_0)?;
        let out = &port::clean_challenges(v)?;
        wire::write_value(w, out, &S_CLEAN_CHALLENGES_OUT)?;
        Ok(())
    })
}

static S_MERGE_CHALLENGES_0: wire::Schema = wire::Schema::Dyn;
static S_MERGE_CHALLENGES_1: wire::Schema = wire::Schema::Dyn;
static S_MERGE_CHALLENGES_OUT: wire::Schema = wire::Schema::Dyn;

/// `mergeChallenges` over the binary wire.
#[napi(js_name = "mergeChallengesWire")]
pub fn merge_challenges_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let a: serde_json::Value = wire::read_value(r, &S_MERGE_CHALLENGES_0)?;
        let b: serde_json::Value = wire::read_value(r, &S_MERGE_CHALLENGES_1)?;
        let out = &port::merge_challenges(a, b)?;
        wire::write_value(w, out, &S_MERGE_CHALLENGES_OUT)?;
        Ok(())
    })
}

static S_SNAPSHOT_KEY_0: wire::Schema = wire::Schema::Dyn;
static S_SNAPSHOT_KEY_OUT: wire::Schema = wire::Schema::Dyn;

/// `snapshotKey` over the binary wire.
#[napi(js_name = "snapshotKeyWire")]
pub fn snapshot_key_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let x: serde_json::Value = wire::read_value(r, &S_SNAPSHOT_KEY_0)?;
        let out = &port::snapshot_key(x)?;
        wire::write_value(w, out, &S_SNAPSHOT_KEY_OUT)?;
        Ok(())
    })
}

static S_MERGE_COACH_0: wire::Schema = wire::Schema::Dyn;
static S_MERGE_COACH_1: wire::Schema = wire::Schema::Dyn;
static S_MERGE_COACH_OUT: wire::Schema = wire::Schema::Dyn;

/// `mergeCoach` over the binary wire.
#[napi(js_name = "mergeCoachWire")]
pub fn merge_coach_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let win: serde_json::Value = wire::read_value(r, &S_MERGE_COACH_0)?;
        let other: serde_json::Value = wire::read_value(r, &S_MERGE_COACH_1)?;
        let out = &port::merge_coach(win, other)?;
        wire::write_value(w, out, &S_MERGE_COACH_OUT)?;
        Ok(())
    })
}

static S_ORDER_MOVED_0: wire::Schema = wire::Schema::Dyn;
static S_ORDER_MOVED_1: wire::Schema = wire::Schema::Dyn;
static S_ORDER_MOVED_OUT: wire::Schema = wire::Schema::Dyn;

/// `orderMoved` over the binary wire.
#[napi(js_name = "orderMovedWire")]
pub fn order_moved_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let a: serde_json::Value = wire::read_value(r, &S_ORDER_MOVED_0)?;
        let b: serde_json::Value = wire::read_value(r, &S_ORDER_MOVED_1)?;
        let out = &port::order_moved(a, b)?;
        wire::write_value(w, out, &S_ORDER_MOVED_OUT)?;
        Ok(())
    })
}
