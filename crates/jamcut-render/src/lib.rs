//! The compositor for JamCut Studio, drawing both the live preview and exports with `wgpu`
//! (Vulkan, Metal, DirectX 12, OpenGL ES and WebGPU): blend modes, colour, chroma key, blur, LUTs,
//! transitions, text and HDR tone mapping.
//!
//! Plan: R3 in `docs/RUST-PLAN.md` (D2, D3, D11). Ported from `packages/renderer` and replaces
//! `packages/render-host`. Empty until R0.3 settles where the preview is drawn.
