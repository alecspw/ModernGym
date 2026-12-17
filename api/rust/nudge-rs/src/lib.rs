//! JS bindings for `nudge.js`: generated from the signatures in `port.rs` by rust-anything.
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

/// `toneOf`.
#[napi(js_name = "toneOf")]
pub fn tone_of(r: String) -> napi::Result<String> {
    crate::run(move || {
        let r = crate::js::from_json(&r)?;
        let out = port::tone_of(r)?;
        crate::js::to_json(&out)
    })
}

/// `nudgeMinute`.
#[napi(js_name = "nudgeMinute")]
pub fn nudge_minute(reminder_time: String) -> napi::Result<String> {
    crate::run(move || {
        let reminder_time = crate::js::from_json(&reminder_time)?;
        let out = port::nudge_minute(reminder_time)?;
        crate::js::to_json(&out)
    })
}

/// `nudgeWindowOpen`.
#[napi(js_name = "nudgeWindowOpen")]
pub fn nudge_window_open(reminder_time: String, hhmm: String) -> napi::Result<String> {
    crate::run(move || {
        let reminder_time = crate::js::from_json(&reminder_time)?;
        let hhmm = crate::js::from_json(&hhmm)?;
        let out = port::nudge_window_open(reminder_time, hhmm)?;
        crate::js::to_json(&out)
    })
}

/// `excusedOn`.
#[napi(js_name = "excusedOn")]
pub fn excused_on(s: String, iso: String) -> napi::Result<String> {
    crate::run(move || {
        let s = crate::js::from_json(&s)?;
        let iso = crate::js::from_json(&iso)?;
        let out = port::excused_on(s, iso)?;
        crate::js::to_json(&out)
    })
}

/// `nudgeFor`.
#[napi(js_name = "nudgeFor")]
pub fn nudge_for(state: String, iso: String) -> napi::Result<String> {
    crate::run(move || {
        let state = crate::js::from_json(&state)?;
        let iso = crate::js::from_json(&iso)?;
        let out = port::nudge_for(state, iso)?;
        crate::js::to_json(&out)
    })
}

/// `lineIndex`.
#[napi(js_name = "lineIndex")]
pub fn line_index(iso: String, n: String) -> napi::Result<String> {
    crate::run(move || {
        let iso = crate::js::from_json(&iso)?;
        let n = crate::js::from_json(&n)?;
        let out = port::line_index(iso, n)?;
        crate::js::to_json(&out)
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

static S_TONE_OF_0: wire::Schema = wire::Schema::Dyn;
static S_TONE_OF_OUT: wire::Schema = wire::Schema::Dyn;

/// `toneOf` over the binary wire.
#[napi(js_name = "toneOfWire")]
pub fn tone_of_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let r_: serde_json::Value = wire::read_value(r, &S_TONE_OF_0)?;
        let out = &port::tone_of(r_)?;
        wire::write_value(w, out, &S_TONE_OF_OUT)?;
        Ok(())
    })
}

static S_NUDGE_MINUTE_0: wire::Schema = wire::Schema::Dyn;
static S_NUDGE_MINUTE_OUT: wire::Schema = wire::Schema::Dyn;

/// `nudgeMinute` over the binary wire.
#[napi(js_name = "nudgeMinuteWire")]
pub fn nudge_minute_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let reminder_time: serde_json::Value = wire::read_value(r, &S_NUDGE_MINUTE_0)?;
        let out = &port::nudge_minute(reminder_time)?;
        wire::write_value(w, out, &S_NUDGE_MINUTE_OUT)?;
        Ok(())
    })
}

static S_NUDGE_WINDOW_OPEN_0: wire::Schema = wire::Schema::Dyn;
static S_NUDGE_WINDOW_OPEN_1: wire::Schema = wire::Schema::Dyn;
static S_NUDGE_WINDOW_OPEN_OUT: wire::Schema = wire::Schema::Dyn;

/// `nudgeWindowOpen` over the binary wire.
#[napi(js_name = "nudgeWindowOpenWire")]
pub fn nudge_window_open_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let reminder_time: serde_json::Value = wire::read_value(r, &S_NUDGE_WINDOW_OPEN_0)?;
        let hhmm: serde_json::Value = wire::read_value(r, &S_NUDGE_WINDOW_OPEN_1)?;
        let out = &port::nudge_window_open(reminder_time, hhmm)?;
        wire::write_value(w, out, &S_NUDGE_WINDOW_OPEN_OUT)?;
        Ok(())
    })
}

static S_EXCUSED_ON_0: wire::Schema = wire::Schema::Dyn;
static S_EXCUSED_ON_1: wire::Schema = wire::Schema::Dyn;
static S_EXCUSED_ON_OUT: wire::Schema = wire::Schema::Dyn;

/// `excusedOn` over the binary wire.
#[napi(js_name = "excusedOnWire")]
pub fn excused_on_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let s: serde_json::Value = wire::read_value(r, &S_EXCUSED_ON_0)?;
        let iso: serde_json::Value = wire::read_value(r, &S_EXCUSED_ON_1)?;
        let out = &port::excused_on(s, iso)?;
        wire::write_value(w, out, &S_EXCUSED_ON_OUT)?;
        Ok(())
    })
}

static S_NUDGE_FOR_0: wire::Schema = wire::Schema::Dyn;
static S_NUDGE_FOR_1: wire::Schema = wire::Schema::Dyn;
static S_NUDGE_FOR_OUT: wire::Schema = wire::Schema::Dyn;

/// `nudgeFor` over the binary wire.
#[napi(js_name = "nudgeForWire")]
pub fn nudge_for_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let state: serde_json::Value = wire::read_value(r, &S_NUDGE_FOR_0)?;
        let iso: serde_json::Value = wire::read_value(r, &S_NUDGE_FOR_1)?;
        let out = &port::nudge_for(state, iso)?;
        wire::write_value(w, out, &S_NUDGE_FOR_OUT)?;
        Ok(())
    })
}

static S_LINE_INDEX_0: wire::Schema = wire::Schema::Dyn;
static S_LINE_INDEX_1: wire::Schema = wire::Schema::Dyn;
static S_LINE_INDEX_OUT: wire::Schema = wire::Schema::Dyn;

/// `lineIndex` over the binary wire.
#[napi(js_name = "lineIndexWire")]
pub fn line_index_wire() -> napi::Result<f64> {
    wire_io(|r, w| {
        let iso: serde_json::Value = wire::read_value(r, &S_LINE_INDEX_0)?;
        let n: serde_json::Value = wire::read_value(r, &S_LINE_INDEX_1)?;
        let out = &port::line_index(iso, n)?;
        wire::write_value(w, out, &S_LINE_INDEX_OUT)?;
        Ok(())
    })
}
