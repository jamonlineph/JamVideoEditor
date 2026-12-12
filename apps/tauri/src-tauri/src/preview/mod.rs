//! Spike R0.3 (docs/RUST-PLAN.md, D3): the preview drawn natively with `wgpu` under a transparent
//! webview, so video frames never pass through the page.
//!
//! The page leaves a transparent hole where the preview goes and reports where the hole is
//! (`preview_area`); a render thread draws the test video there. How the native layer gets under the
//! webview differs on each platform:
//!   Windows  a DXGI swapchain on the window itself; WebView2 is a child window above it
//!   macOS    an NSView with a Metal layer inserted below the WKWebView
//!   iOS      a UIView with a Metal layer inserted below the WKWebView
//!   Android  a SurfaceView added below the WebView (its surface sits behind the window)
//!   Linux    no surface: X11 cannot blend a child window under WebKitGTK, so frames are read back
//!            and GTK paints them under the webview in a GtkOverlay

mod render;

#[cfg(target_os = "android")]
mod android;
#[cfg(any(target_os = "macos", target_os = "ios"))]
mod apple;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "windows")]
mod windows;

use serde::{Deserialize, Serialize};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, Mutex};
use tauri::{State, WebviewWindow};

pub use render::Shared;

/// The page's colour behind everything (the panels' background, #141416).
pub const BACKGROUND: [u8; 3] = [20, 20, 22];

/// What the render thread is told.
pub enum Msg {
    /// Where the preview goes, in the page's CSS pixels, and the page's device pixel ratio.
    Area(CssRect, f64),
    /// The surface's new size in pixels (desktop windows; phones follow their view's size).
    #[cfg_attr(mobile, allow(dead_code))]
    Resize(u32, u32),
    /// Play or pause the clip.
    Play(bool),
}

/// A rectangle in CSS pixels, as `getBoundingClientRect()` gives it.
#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq)]
pub struct CssRect {
    /// Left.
    pub x: f64,
    /// Top.
    pub y: f64,
    /// Width.
    pub width: f64,
    /// Height.
    pub height: f64,
}

/// The preview, once started.
#[derive(Default)]
pub struct PreviewState(Mutex<Option<(Sender<Msg>, Arc<Shared>)>>);

/// Puts the native layer under the webview and starts drawing. Returns at once; the page polls
/// `preview_status` for the GPU, the surface and the frame times. `maximize` (desktop) fills the
/// screen first, which the CI check wants (runner screens are small). `backends` ("gl", "vulkan",
/// a comma list as in `WGPU_BACKEND`) limits the GPU backends, for test runs.
#[tauri::command]
pub fn preview_start(
    window: WebviewWindow,
    state: State<'_, PreviewState>,
    maximize: bool,
    backends: Option<String>,
) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    if slot.is_some() {
        return Ok(());
    }
    let backends = match backends.as_deref().map(str::trim) {
        None | Some("") => None,
        Some(list) => match jamcut_render::wgpu::Backends::from_comma_list(list) {
            b if b.is_empty() => return Err(format!("no backend named in {list:?}")),
            b => Some(b),
        },
    };
    let (tx, rx) = channel();
    let shared = Arc::new(Shared::new(METHOD, backends));
    #[cfg(desktop)]
    {
        if maximize {
            window.maximize().map_err(|e| e.to_string())?;
        }
        let tx = tx.clone();
        window.on_window_event(move |event| {
            if let tauri::WindowEvent::Resized(size) = event {
                let _ = tx.send(Msg::Resize(size.width, size.height));
            }
        });
    }
    #[cfg(mobile)]
    let _ = maximize;
    attach(window, rx, shared.clone())?;
    *slot = Some((tx, shared));
    Ok(())
}

/// Where the preview's hole is now (on load, on resize, on layout changes).
#[tauri::command]
pub fn preview_area(state: State<'_, PreviewState>, area: CssRect, scale: f64) -> Result<(), String> {
    send(&state, Msg::Area(area, scale))
}

/// Plays or pauses the test clip.
#[tauri::command]
pub fn preview_play(state: State<'_, PreviewState>, playing: bool) -> Result<(), String> {
    send(&state, Msg::Play(playing))
}

/// The GPU, the surface, frame times, and the error if the preview could not start.
#[tauri::command]
pub fn preview_status(state: State<'_, PreviewState>) -> Result<render::Status, String> {
    let slot = state.0.lock().map_err(|e| e.to_string())?;
    let (_, shared) = slot.as_ref().ok_or("the preview has not started")?;
    Ok(shared.status())
}

fn send(state: &State<'_, PreviewState>, msg: Msg) -> Result<(), String> {
    let slot = state.0.lock().map_err(|e| e.to_string())?;
    let (tx, _) = slot.as_ref().ok_or("the preview has not started")?;
    tx.send(msg).map_err(|_| "the preview stopped".to_string())
}

#[cfg(target_os = "windows")]
const METHOD: &str = "DXGI swapchain below WebView2 (transparent)";
#[cfg(target_os = "macos")]
const METHOD: &str = "NSView with a CAMetalLayer below the WKWebView (transparent through drawsBackground)";
#[cfg(target_os = "ios")]
const METHOD: &str = "UIView with a CAMetalLayer below the WKWebView (not opaque)";
#[cfg(target_os = "android")]
const METHOD: &str = "SurfaceView below the WebView (transparent background)";
#[cfg(target_os = "linux")]
const METHOD: &str = "offscreen render read back, painted by GTK under WebKitGTK in a GtkOverlay";

#[cfg(target_os = "android")]
use android::attach;
#[cfg(any(target_os = "macos", target_os = "ios"))]
use apple::attach;
#[cfg(target_os = "linux")]
use linux::attach;
#[cfg(target_os = "windows")]
use windows::attach;
