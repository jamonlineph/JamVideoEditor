//! Linux: WebKitGTK cannot sit over a GPU surface. A transparent X11 child window is not blended
//! with what is under it, so the frames are drawn off screen, read back, and GTK paints them under
//! the webview: the webview moves into a GtkOverlay whose bottom layer is a DrawingArea.

use super::render::{Frame, Target, spawn};
use super::{BACKGROUND, Msg, Shared};
use gtk::prelude::*;
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::mpsc::Receiver;
use std::sync::{Arc, Mutex};
use tauri::WebviewWindow;
use tauri::window::Color;

/// The newest frame from the render thread, waiting for GTK.
type Slot = Arc<Mutex<Option<Frame>>>;

pub fn attach(window: WebviewWindow, rx: Receiver<Msg>, shared: Arc<Shared>) -> Result<(), String> {
    window
        .as_ref()
        .set_background_color(Some(Color(0, 0, 0, 0)))
        .map_err(|e| e.to_string())?;
    let slot: Slot = Arc::default();
    let incoming = slot.clone();
    let fail = shared.clone();
    window
        .with_webview(move |platform| {
            if let Err(e) = restack(platform.inner().upcast(), slot) {
                fail.fail(e);
            }
        })
        .map_err(|e| e.to_string())?;
    let sink = move |frame: Frame| {
        if let Ok(mut s) = incoming.lock() {
            *s = Some(frame);
        }
    };
    spawn(Target::Frames(Box::new(sink)), rx, shared);
    Ok(())
}

/// Moves the webview into an overlay over a drawing area that paints the newest frame.
fn restack(webview: gtk::Widget, slot: Slot) -> Result<(), String> {
    let parent = webview
        .parent()
        .and_then(|p| p.downcast::<gtk::Box>().ok())
        .ok_or("the webview is not in the window's box")?;
    let overlay = gtk::Overlay::new();
    let area = gtk::DrawingArea::new();
    overlay.add(&area);
    parent.remove(&webview);
    overlay.add_overlay(&webview);
    parent.pack_start(&overlay, true, true, 0);
    overlay.show_all();

    // The frame on screen, as a Cairo surface over the pixels (no copy).
    let shown: Rc<RefCell<Option<(gtk::cairo::ImageSurface, Frame)>>> = Rc::default();
    // On each display frame, take a new frame if there is one and ask for a repaint.
    let pending = shown.clone();
    area.add_tick_callback(move |area, _| {
        let next = slot.lock().ok().and_then(|mut s| s.take());
        if let Some(mut frame) = next {
            let pixels = std::mem::take(&mut frame.pixels);
            let stride = (frame.width * 4) as i32;
            match gtk::cairo::ImageSurface::create_for_data(
                pixels,
                gtk::cairo::Format::ARgb32,
                frame.width as i32,
                frame.height as i32,
                stride,
            ) {
                Ok(image) => {
                    image.set_device_scale(frame.scale, frame.scale);
                    *pending.borrow_mut() = Some((image, frame));
                    area.queue_draw();
                }
                Err(e) => eprintln!("preview: no Cairo surface for a frame: {e}"),
            }
        }
        gtk::glib::ControlFlow::Continue
    });
    area.connect_draw(move |_, cr| {
        let [r, g, b] = BACKGROUND.map(|c| f64::from(c) / 255.0);
        cr.set_source_rgb(r, g, b);
        let _ = cr.paint();
        if let Some((image, frame)) = shown.borrow().as_ref()
            && cr.set_source_surface(image, frame.area.x, frame.area.y).is_ok()
        {
            let _ = cr.paint();
        }
        gtk::glib::Propagation::Stop
    });
    Ok(())
}
