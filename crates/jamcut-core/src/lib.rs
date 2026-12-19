//! The timeline model of JamCut Studio: project schema and migrations, edit operations,
//! keyframes, speed, transcript edits, undo history and scene evaluation.
//!
//! Pure Rust with no platform code, so it builds for every target, WebAssembly included.
//! It is ported from `packages/core` (TypeScript) one module at a time; each module must give
//! the same results as the TypeScript one (see `tests/parity_*.rs`).

pub mod schema;
pub mod units;
