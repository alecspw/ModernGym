//! JS bindings for `queue.js`: generated from the signatures in `port.rs` by rust-anything.
//! Regenerate with `rust-anything refresh` after changing them.

#![cfg_attr(not(feature = "bindings"), allow(dead_code))]

// `bindings` (on by default) is the napi module `index.cjs` loads. nudge-rs builds this crate as a plain library
// without it, so that its own module does not carry a second set of the same exports.
#[cfg(feature = "bindings")]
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

/// `dayPick`.
#[cfg(feature = "bindings")]
#[napi(js_name = "dayPick")]
pub fn day_pick(s: String, iso: String) -> napi::Result<String> {
    crate::run(move || {
        let s = crate::js::from_json(&s)?;
        let iso = crate::js::from_json(&iso)?;
        let out = port::day_pick(s, iso)?;
        crate::js::to_json(&out)
    })
}

/// `pinState`.
#[cfg(feature = "bindings")]
#[napi(js_name = "pinState")]
pub fn pin_state(s: String, id: String, today: String, iso: String) -> napi::Result<String> {
    crate::run(move || {
        let s = crate::js::from_json(&s)?;
        let id = crate::js::from_json(&id)?;
        let today = crate::js::from_json(&today)?;
        let iso = crate::js::from_json(&iso)?;
        let out = port::pin_state(s, id, today, iso)?;
        crate::js::to_json(&out)
    })
}

/// `loopIds`.
#[cfg(feature = "bindings")]
#[napi(js_name = "loopIds")]
pub fn loop_ids(s: String) -> napi::Result<String> {
    crate::run(move || {
        let s = crate::js::from_json(&s)?;
        let out = port::loop_ids(s)?;
        crate::js::to_json(&out)
    })
}

/// `effectiveRoutineId`.
#[cfg(feature = "bindings")]
#[napi(js_name = "effectiveRoutineId")]
pub fn effective_routine_id(s: String, iso: String, today: String) -> napi::Result<String> {
    crate::run(move || {
        let s = crate::js::from_json(&s)?;
        let iso = crate::js::from_json(&iso)?;
        let today = crate::js::from_json(&today)?;
        let out = port::effective_routine_id(s, iso, today)?;
        crate::js::to_json(&out)
    })
}

/// `queueLiveOn`.
#[cfg(feature = "bindings")]
#[napi(js_name = "queueLiveOn")]
pub fn queue_live_on(s: String, iso: String) -> napi::Result<String> {
    crate::run(move || {
        let s = crate::js::from_json(&s)?;
        let iso = crate::js::from_json(&iso)?;
        let out = port::queue_live_on(s, iso)?;
        crate::js::to_json(&out)
    })
}

// ---- the binary wire ------------------------------------------------------------------------

#[cfg(feature = "bindings")]
type WireBuffers = (napi::bindgen_prelude::Uint8Array, napi::bindgen_prelude::Uint8Array, napi::bindgen_prelude::Uint32Array);

#[cfg(feature = "bindings")]
thread_local! {
    static WIRE: std::cell::RefCell<Option<WireBuffers>> = const { std::cell::RefCell::new(None) };
    static PENDING: std::cell::RefCell<Vec<u8>> = const { std::cell::RefCell::new(Vec::new()) };
    static SCRATCH: std::cell::RefCell<Vec<u8>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// Registers the argument, result and argument-length buffers `index.cjs` uses.
#[cfg(feature = "bindings")]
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
#[cfg(feature = "bindings")]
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
#[cfg(feature = "bindings")]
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

static S_DAY_PICK_0: wire::Schema = wire::Schema::Dyn;
static S_DAY_PICK_1: wire::Schema = wire::Schema::Dyn;
static S_DAY_PICK_OUT: wire::Schema = wire::Schema::Dyn;

/// `dayPick` over the binary wire.
#[cfg(feature = "bindings")]
#[napi(js_name = "dayPickWire")]
pub fn day_pick_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let s: serde_json::Value = wire::read_value(r, &S_DAY_PICK_0)?;
        let iso: serde_json::Value = wire::read_value(r, &S_DAY_PICK_1)?;
        let out = &port::day_pick(s, iso)?;
        wire::write_value(w, out, &S_DAY_PICK_OUT)?;
        Ok(())
    })
}

static S_PIN_STATE_0: wire::Schema = wire::Schema::Dyn;
static S_PIN_STATE_1: wire::Schema = wire::Schema::Dyn;
static S_PIN_STATE_3: wire::Schema = wire::Schema::Dyn;
static S_PIN_STATE_OUT: wire::Schema = wire::Schema::Dyn;

/// `pinState` over the binary wire.
#[cfg(feature = "bindings")]
#[napi(js_name = "pinStateWire")]
pub fn pin_state_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let s: serde_json::Value = wire::read_value(r, &S_PIN_STATE_0)?;
        let id: serde_json::Value = wire::read_value(r, &S_PIN_STATE_1)?;
        let today: Option<serde_json::Value> = wire::read_dyn_opt(r)?;
        let iso: serde_json::Value = wire::read_value(r, &S_PIN_STATE_3)?;
        let out = &port::pin_state(s, id, today, iso)?;
        wire::write_value(w, out, &S_PIN_STATE_OUT)?;
        Ok(())
    })
}

static S_LOOP_IDS_0: wire::Schema = wire::Schema::Dyn;
static S_LOOP_IDS_OUT: wire::Schema = wire::Schema::Dyn;

/// `loopIds` over the binary wire.
#[cfg(feature = "bindings")]
#[napi(js_name = "loopIdsWire")]
pub fn loop_ids_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let s: serde_json::Value = wire::read_value(r, &S_LOOP_IDS_0)?;
        let out = &port::loop_ids(s)?;
        wire::write_value(w, out, &S_LOOP_IDS_OUT)?;
        Ok(())
    })
}

static S_EFFECTIVE_ROUTINE_ID_0: wire::Schema = wire::Schema::Dyn;
static S_EFFECTIVE_ROUTINE_ID_1: wire::Schema = wire::Schema::Dyn;
static S_EFFECTIVE_ROUTINE_ID_OUT: wire::Schema = wire::Schema::Dyn;

/// `effectiveRoutineId` over the binary wire.
#[cfg(feature = "bindings")]
#[napi(js_name = "effectiveRoutineIdWire")]
pub fn effective_routine_id_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let s: serde_json::Value = wire::read_value(r, &S_EFFECTIVE_ROUTINE_ID_0)?;
        let iso: serde_json::Value = wire::read_value(r, &S_EFFECTIVE_ROUTINE_ID_1)?;
        let today: Option<serde_json::Value> = wire::read_dyn_opt(r)?;
        let out = &port::effective_routine_id(s, iso, today)?;
        wire::write_value(w, out, &S_EFFECTIVE_ROUTINE_ID_OUT)?;
        Ok(())
    })
}

static S_QUEUE_LIVE_ON_0: wire::Schema = wire::Schema::Dyn;
static S_QUEUE_LIVE_ON_1: wire::Schema = wire::Schema::Dyn;
static S_QUEUE_LIVE_ON_OUT: wire::Schema = wire::Schema::Dyn;

/// `queueLiveOn` over the binary wire.
#[cfg(feature = "bindings")]
#[napi(js_name = "queueLiveOnWire")]
pub fn queue_live_on_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let s: serde_json::Value = wire::read_value(r, &S_QUEUE_LIVE_ON_0)?;
        let iso: serde_json::Value = wire::read_value(r, &S_QUEUE_LIVE_ON_1)?;
        let out = &port::queue_live_on(s, iso)?;
        wire::write_value(w, out, &S_QUEUE_LIVE_ON_OUT)?;
        Ok(())
    })
}
