//! Android: a SurfaceView added below the WebView in the same parent. A SurfaceView's surface sits
//! behind the window and shows through where the views above it are transparent, so the WebView
//! only needs a transparent background. The surface appears after layout: the render thread waits
//! for it, then makes a wgpu surface from its ANativeWindow.
#![allow(unsafe_code)] // JNI and the NDK's ANativeWindow.

use super::render::{Target, spawn};
use super::{Msg, Shared};
use jamcut_render::wgpu;
use jamcut_render::wgpu::rwh::{AndroidDisplayHandle, AndroidNdkWindowHandle, RawDisplayHandle, RawWindowHandle};
use jni::JavaVM;
use jni::objects::{GlobalRef, JObject, JValue};
use std::ffi::c_void;
use std::ptr::NonNull;
use std::sync::Arc;
use std::sync::mpsc::Receiver;
use std::time::{Duration, Instant};
use tauri::WebviewWindow;
use tauri::window::Color;

#[link(name = "android")]
unsafe extern "C" {
    fn ANativeWindow_fromSurface(env: *mut c_void, surface: *mut c_void) -> *mut c_void;
    fn ANativeWindow_getWidth(window: *mut c_void) -> i32;
    fn ANativeWindow_getHeight(window: *mut c_void) -> i32;
}

pub fn attach(window: WebviewWindow, rx: Receiver<Msg>, shared: Arc<Shared>) -> Result<(), String> {
    window
        .as_ref()
        .set_background_color(Some(Color(0, 0, 0, 0)))
        .map_err(|e| e.to_string())?;
    let fail = shared.clone();
    window
        .with_webview(move |platform| {
            platform.jni_handle().exec(
                move |env, activity, webview| match add_surface_view(env, activity, webview) {
                    Ok((vm, holder)) => {
                        let shared2 = shared.clone();
                        let instance = shared.instance();
                        let started = std::thread::Builder::new()
                            .name("preview-surface".into())
                            .spawn(move || match wait_for_surface(&vm, &holder, instance) {
                                Ok(target) => spawn(target, rx, shared2),
                                Err(e) => shared2.fail(e),
                            });
                        if let Err(e) = started {
                            shared.fail(e.to_string());
                        }
                    }
                    Err(e) => fail.fail(format!("no SurfaceView: {e}")),
                },
            )
        })
        .map_err(|e| e.to_string())
}

/// On the UI thread: a SurfaceView at the bottom of the WebView's parent, filling it.
fn add_surface_view(
    env: &mut jni::JNIEnv,
    activity: &JObject,
    webview: &JObject,
) -> jni::errors::Result<(JavaVM, GlobalRef)> {
    let view = env.new_object(
        "android/view/SurfaceView",
        "(Landroid/content/Context;)V",
        &[JValue::Object(activity)],
    )?;
    let parent = env
        .call_method(webview, "getParent", "()Landroid/view/ViewParent;", &[])?
        .l()?;
    // Index 0: under the WebView. The parent (a FrameLayout) makes it fill the same area.
    env.call_method(
        &parent,
        "addView",
        "(Landroid/view/View;I)V",
        &[JValue::Object(&view), JValue::Int(0)],
    )?;
    let holder = env
        .call_method(&view, "getHolder", "()Landroid/view/SurfaceHolder;", &[])?
        .l()?;
    Ok((env.get_java_vm()?, env.new_global_ref(holder)?))
}

/// Waits (up to ten seconds) for the SurfaceView's surface, then makes a wgpu surface on it.
fn wait_for_surface(vm: &JavaVM, holder: &GlobalRef, instance: wgpu::Instance) -> Result<Target, String> {
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        let surface = env
            .call_method(holder.as_obj(), "getSurface", "()Landroid/view/Surface;", &[])
            .and_then(|s| s.l())
            .map_err(|e| e.to_string())?;
        let valid = !surface.is_null()
            && env
                .call_method(&surface, "isValid", "()Z", &[])
                .and_then(|v| v.z())
                .map_err(|e| e.to_string())?;
        if valid {
            // SAFETY: a valid android.view.Surface and this thread's JNI environment; the window
            // returned holds a reference that keeps it alive for the app's lifetime (the spike never
            // releases it).
            let native = unsafe { ANativeWindow_fromSurface(env.get_raw().cast(), surface.as_raw().cast()) };
            let native = NonNull::new(native).ok_or("no ANativeWindow for the surface")?;
            // SAFETY: a live ANativeWindow.
            let size = unsafe {
                (
                    ANativeWindow_getWidth(native.as_ptr()),
                    ANativeWindow_getHeight(native.as_ptr()),
                )
            };
            // SAFETY: the native window stays alive (see above).
            let surface = unsafe {
                instance.create_surface_unsafe(wgpu::SurfaceTargetUnsafe::RawHandle {
                    raw_display_handle: Some(RawDisplayHandle::Android(AndroidDisplayHandle::new())),
                    raw_window_handle: RawWindowHandle::AndroidNdk(AndroidNdkWindowHandle::new(native)),
                })
            }
            .map_err(|e| e.to_string())?;
            return Ok(Target::Surface {
                instance,
                surface,
                size: (size.0.max(1) as u32, size.1.max(1) as u32),
                origin: (0.0, 0.0),
            });
        }
        if Instant::now() > deadline {
            return Err("the SurfaceView's surface never became valid".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}
