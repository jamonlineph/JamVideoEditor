//! Windows: a DXGI swapchain under WebView2, which is a child window with a transparent background.
//! Two ways to get it there (R0.3 tried both):
//! - a DirectComposition visual on the window, below its child windows (the default): DWM puts the
//!   video, then the page, together without the window or WebView2 redrawing for it;
//! - a swapchain on the window itself (`WGPU_DX12_PRESENTATION_SYSTEM=Hwnd`), which needs the window
//!   to stop clipping its children, so every present draws over WebView2's area.
#![allow(unsafe_code)] // Win32 calls on the window's own handle.

use super::render::{Target, spawn};
use super::{Msg, Shared};
use jamcut_render::wgpu::Dx12SwapchainKind;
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
    let kind = Dx12SwapchainKind::from_env().unwrap_or(Dx12SwapchainKind::DxgiFromVisual);
    if kind == Dx12SwapchainKind::DxgiFromHwnd {
        // A window that clips its children leaves their area out of its own drawing, swapchain
        // included.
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
    }
    shared.update(|s| {
        s.method = match kind {
            Dx12SwapchainKind::DxgiFromVisual => {
                "DirectComposition visual below WebView2 (transparent), composed by DWM".into()
            }
            Dx12SwapchainKind::DxgiFromHwnd => "DXGI swapchain on the window, WebView2 (transparent) above it".into(),
        }
    });
    // Only Direct3D 12 presents through a visual; the other backends stay out of the way.
    let instance = Gpu::instance_with(|desc| {
        desc.backend_options.dx12.presentation_system = kind;
        if kind == Dx12SwapchainKind::DxgiFromVisual {
            desc.backends = wgpu::Backends::DX12;
        }
    });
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
