//! The compositor for JamCut Studio, drawing both the live preview and exports with `wgpu`
//! (Vulkan, Metal, DirectX 12, OpenGL ES and WebGPU): blend modes, colour, chroma key, blur, LUTs,
//! transitions, text and HDR tone mapping.
//!
//! Plan: R3 in `docs/RUST-PLAN.md` (D2, D3, D11). Ported from `packages/renderer` and replaces
//! `packages/render-host`. What is here so far comes from spike R0.3 (the native preview surface):
//! device setup, a test video standing in for decoded frames, and the layer that draws a YUV frame
//! into a window's surface or into a texture.

pub mod stats;
pub mod test_video;

#[cfg(not(target_os = "wasi"))]
mod gpu;
#[cfg(not(target_os = "wasi"))]
mod offscreen;
#[cfg(all(target_os = "ios", target_abi = "sim"))]
mod simulator;
#[cfg(not(target_os = "wasi"))]
mod video;

#[cfg(not(target_os = "wasi"))]
pub use gpu::{Gpu, GpuError, GpuInfo};
#[cfg(not(target_os = "wasi"))]
pub use offscreen::Offscreen;
#[cfg(not(target_os = "wasi"))]
pub use video::{PixelOrder, Rect, VideoLayer};
/// The `wgpu` this crate is built on, for callers that make surfaces.
#[cfg(not(target_os = "wasi"))]
pub use wgpu;
