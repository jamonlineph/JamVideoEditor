//! WebAssembly bindings for JamCut Studio. The editor screens (React) will call the timeline
//! model through these instead of the TypeScript `@jamcut/core` (D10 and R1.8 in
//! `docs/RUST-PLAN.md`), and the browser edition (R8) builds on them.
//!
//! Names follow the TypeScript ones (`formatTimecode`, not `format_timecode`) so callers do not
//! change when they switch.

use jamcut_core::units;
use wasm_bindgen::prelude::*;

/// SMPTE-style timecode for a time; drop-frame at 29.97 and 59.94.
#[wasm_bindgen(js_name = formatTimecode)]
pub fn format_timecode(seconds: f64, fps: f64) -> String {
    units::format_timecode(seconds, fps)
}

/// The exact rate behind a frame rate label (29.97 is 30000/1001).
#[wasm_bindgen(js_name = exactFps)]
pub fn exact_fps(fps: f64) -> f64 {
    units::exact_fps(fps)
}

/// The version of the Rust engine these bindings come from.
#[wasm_bindgen(js_name = engineVersion)]
pub fn engine_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
