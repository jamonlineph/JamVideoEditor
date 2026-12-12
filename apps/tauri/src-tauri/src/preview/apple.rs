//! macOS and iOS: a view with a Metal layer, inserted below the WKWebView in the same superview and
//! resized with it. The webview must not draw its own background: on iOS that is `opaque = NO` and a
//! clear background colour (public API); on macOS it is the `drawsBackground` key, which is private
//! API (wry uses the same key for transparent windows). See R0.3 in docs/RUST-PLAN.md.
#![allow(unsafe_code)] // Objective-C calls on the webview's own views.

use super::render::{Target, spawn};
use super::{Msg, Shared};
use jamcut_render::wgpu;
use jamcut_render::wgpu::rwh::{RawDisplayHandle, RawWindowHandle};
use std::ffi::c_void;
use std::ptr::NonNull;
use std::sync::Arc;
use std::sync::mpsc::Receiver;
use tauri::WebviewWindow;

pub fn attach(window: WebviewWindow, rx: Receiver<Msg>, shared: Arc<Shared>) -> Result<(), String> {
    let fail = shared.clone();
    let instance = shared.instance();
    window
        .with_webview(move |platform| {
            // SAFETY: the pointer is the window's live WKWebView, and this runs on the main thread.
            match unsafe { insert_below(platform.inner(), instance) } {
                Ok(target) => spawn(target, rx, shared),
                Err(e) => fail.fail(e),
            }
        })
        .map_err(|e| e.to_string())
}

/// Makes the view, puts it under the webview, and makes a surface on it.
///
/// # Safety
/// `webview` must be a live WKWebView, and this must run on the main thread.
#[cfg(target_os = "macos")]
unsafe fn insert_below(webview: *mut c_void, instance: wgpu::Instance) -> Result<Target, String> {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSAutoresizingMaskOptions, NSView, NSWindowOrderingMode};
    use objc2_foundation::{NSNumber, NSObjectNSKeyValueCoding, ns_string};

    let mtm = MainThreadMarker::new().ok_or("not on the main thread")?;
    // SAFETY: the caller passes a live WKWebView, which is an NSView.
    let webview: &NSView = unsafe { &*webview.cast::<NSView>() };
    // SAFETY: reading the superview of a view on the main thread.
    let parent = unsafe { webview.superview() }.ok_or("the webview has no superview")?;
    let frame = webview.frame();
    let view = NSView::initWithFrame(mtm.alloc(), frame);
    view.setAutoresizingMask(
        NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable,
    );
    view.setWantsLayer(true);
    parent.addSubview_positioned_relativeTo(&view, NSWindowOrderingMode::Below, Some(webview));
    // Private API: WKWebView has no public way to stop drawing its white background on macOS.
    // SAFETY: KVC with a key WKWebView has; the value is an NSNumber as it expects.
    unsafe { webview.setValue_forKey(Some(&NSNumber::numberWithBool(false)), ns_string!("drawsBackground")) };
    let scale = webview.window().map_or(1.0, |w| w.backingScaleFactor());
    let size = (
        (frame.size.width * scale).round() as u32,
        (frame.size.height * scale).round() as u32,
    );
    // The window's content runs under the title bar, and WebKit starts the page below it: the
    // page's (0, 0) is the webview's safe area corner, not its frame's (R0.3 on macOS 26).
    let inset = webview.safeAreaInsets();
    let handle = RawWindowHandle::AppKit(jamcut_render::wgpu::rwh::AppKitWindowHandle::new(
        NonNull::from(&*view).cast(),
    ));
    let display = RawDisplayHandle::AppKit(jamcut_render::wgpu::rwh::AppKitDisplayHandle::new());
    // The superview keeps the view alive for the window's lifetime.
    surface(instance, handle, display, size, (inset.left * scale, inset.top * scale))
}

/// Makes the view, puts it under the webview, and makes a surface on it.
///
/// # Safety
/// `webview` must be a live WKWebView, and this must run on the main thread.
#[cfg(target_os = "ios")]
unsafe fn insert_below(webview: *mut c_void, instance: wgpu::Instance) -> Result<Target, String> {
    use objc2::MainThreadMarker;
    use objc2::rc::Retained;
    use objc2_ui_kit::{UIColor, UIScrollView, UITraitEnvironment, UIView, UIViewAutoresizing};

    let mtm = MainThreadMarker::new().ok_or("not on the main thread")?;
    // SAFETY: the caller passes a live WKWebView, which is a UIView.
    let webview: &UIView = unsafe { &*webview.cast::<UIView>() };
    let parent = webview.superview().ok_or("the webview has no superview")?;
    let frame = webview.frame();
    let view = UIView::initWithFrame(mtm.alloc(), frame);
    view.setAutoresizingMask(UIViewAutoresizing::FlexibleWidth | UIViewAutoresizing::FlexibleHeight);
    parent.insertSubview_belowSubview(&view, webview);
    let clear = UIColor::clearColor();
    webview.setOpaque(false);
    webview.setBackgroundColor(Some(&clear));
    // SAFETY: WKWebView's `scrollView` returns its UIScrollView.
    let scroll: Retained<UIScrollView> = unsafe { objc2::msg_send![webview, scrollView] };
    scroll.setBackgroundColor(Some(&clear));
    // The page starts below the status bar: its (0, 0) is offset by the scroll view's inset.
    let inset = scroll.adjustedContentInset();
    // The screen's scale. WKWebView's own `contentScaleFactor` stays 1 because the view draws nothing
    // itself, which made the video 3× too big on a 3× iPhone (R0.3).
    // SAFETY: the trait collection is read on the main thread.
    let scale = match unsafe { webview.traitCollection().displayScale() } {
        s if s > 0.0 => s,
        _ => webview.contentScaleFactor(),
    };
    let size = (
        (frame.size.width * scale).round() as u32,
        (frame.size.height * scale).round() as u32,
    );
    let handle = RawWindowHandle::UiKit(jamcut_render::wgpu::rwh::UiKitWindowHandle::new(
        NonNull::from(&*view).cast(),
    ));
    let display = RawDisplayHandle::UiKit(jamcut_render::wgpu::rwh::UiKitDisplayHandle::new());
    surface(instance, handle, display, size, (inset.left * scale, inset.top * scale))
}

fn surface(
    instance: wgpu::Instance,
    window: RawWindowHandle,
    display: RawDisplayHandle,
    size: (u32, u32),
    origin: (f64, f64),
) -> Result<Target, String> {
    // SAFETY: the view lives as long as the window (its superview holds it).
    let surface = unsafe {
        instance.create_surface_unsafe(wgpu::SurfaceTargetUnsafe::RawHandle {
            raw_display_handle: Some(display),
            raw_window_handle: window,
        })
    }
    .map_err(|e| e.to_string())?;
    Ok(Target::Surface {
        instance,
        surface,
        size,
        origin,
    })
}
