//! Windows: a DXGI swapchain on the window itself. WebView2 is a child window above it and, with a
//! transparent background, lets the swapchain show through where the page is transparent.
#![allow(unsafe_code)] // Win32 calls on the window's own handle.

use super::render::{Target, spawn};
use super::{Msg, Shared};
use jamcut_render::wgpu::rwh::{HasWindowHandle, RawWindowHandle};
use jamcut_render::{Gpu, wgpu};
use std::sync::Arc;
use std::sync::mpsc::Receiver;
use tauri::WebviewWindow;
use tauri::window::Color;
use windows_sys::Win32::UI::WindowsAndMessaging::{GWL_STYLE, GetWindowLongPtrW, SetWindowLongPtrW, WS_CLIPCHILDREN};

pub fn attach(window: WebviewWindow, rx: Receiver<Msg>, shared: Arc<Shared>) -> Result<(), String> {
    window
        .as_ref()
        .set_background_color(Some(Color(0, 0, 0, 0)))
        .map_err(|e| e.to_string())?;
    // A window that clips its children leaves their area out of its own drawing, swapchain included.
    if let Ok(handle) = window.window_handle()
        && let RawWindowHandle::Win32(h) = handle.as_raw()
    {
        let hwnd = h.hwnd.get() as windows_sys::Win32::Foundation::HWND;
        // SAFETY: `hwnd` is this app's live top-level window; only its style bits change.
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            SetWindowLongPtrW(hwnd, GWL_STYLE, style & !(WS_CLIPCHILDREN as isize));
        }
    }
    let instance = Gpu::instance();
    let size = window.inner_size().map_err(|e| e.to_string())?;
    let surface: wgpu::Surface<'static> = instance.create_surface(window).map_err(|e| e.to_string())?;
    spawn(
        Target::Surface {
            instance,
            surface,
            size: (size.width, size.height),
            origin: (0.0, 0.0),
        },
        rx,
        shared,
    );
    Ok(())
}
