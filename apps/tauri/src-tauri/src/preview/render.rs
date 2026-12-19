//! The render thread: plays the test clip and draws it into the platform's surface, or into a
//! texture whose pixels go to the toolkit (Linux). Measures what every frame costs.

use super::{BACKGROUND, CssRect, Msg};
use jamcut_render::stats::{FrameStats, FrameSummary};
use jamcut_render::test_video::TestVideo;
use jamcut_render::{GpuInfo, Offscreen, PixelOrder, Rect, VideoLayer, wgpu};
use serde::Serialize;
use std::sync::Mutex;
use std::sync::mpsc::{Receiver, TryRecvError};
use std::time::{Duration, Instant};

/// Where the render thread draws.
pub enum Target {
    /// A surface under the webview, its size in pixels, and where the page's (0, 0) is in it.
    #[cfg_attr(target_os = "linux", allow(dead_code))]
    Surface {
        instance: wgpu::Instance,
        surface: wgpu::Surface<'static>,
        size: (u32, u32),
        origin: (f64, f64),
    },
    /// Frames for the toolkit to paint (each one BGRA, sized to the preview's area).
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    Frames(Box<dyn FnMut(Frame) + Send>),
}

/// A frame read back for the toolkit: BGRA rows, and where it goes in CSS pixels.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub struct Frame {
    /// Width in pixels.
    pub width: u32,
    /// Height in pixels.
    pub height: u32,
    /// Tightly packed BGRA rows, opaque.
    pub pixels: Vec<u8>,
    /// Where it goes on the page.
    pub area: CssRect,
    /// Device pixels per CSS pixel.
    pub scale: f64,
}

/// What `preview_status` reports.
#[derive(Clone, Debug, Default, Serialize)]
pub struct Status {
    /// How the native layer gets under the webview on this platform.
    pub method: String,
    /// Set once the GPU and surface are up.
    pub ready: bool,
    /// Why the preview could not start or stopped.
    pub error: Option<String>,
    /// The backends a test run asked for (`smoke.mjs --backend`), if any.
    pub backends: Option<String>,
    /// The adapter.
    pub gpu: Option<Adapter>,
    /// The surface's format, alpha mode and present mode, or the readback format.
    pub surface: Option<String>,
    /// The surface (or readback) size in pixels.
    pub size: (u32, u32),
    /// Where the page's (0, 0) is in the surface, in pixels (a title bar or status bar above the
    /// page moves it).
    pub origin: (f64, f64),
    /// Where the video is drawn, in surface pixels: x, y, width, height.
    pub area: Option<[f32; 4]>,
    /// The test clip: width, height, frames per second.
    pub clip: (u32, u32, f64),
    /// Whether the clip is playing.
    pub playing: bool,
    /// Frame times.
    pub frames: Frames,
    /// Where a frame's time goes.
    pub phases: Phases,
}

/// Average milliseconds a frame spent in each step, over the frames since the last report.
/// Surfaces: uploading the clip's frame, getting the surface's texture (this waits for a free
/// buffer), recording and submitting the draw, presenting. Linux: the upload, drawing and reading
/// back (`draw`), and handing the pixels to GTK (`present`).
#[derive(Clone, Copy, Debug, Default, Serialize)]
pub struct Phases {
    upload: f64,
    acquire: f64,
    draw: f64,
    present: f64,
}

/// Sums for [`Phases`].
#[derive(Default)]
struct PhaseSums {
    ms: [f64; 4],
    frames: u32,
}

impl PhaseSums {
    /// One frame's upload, acquire, draw and present times.
    fn add(&mut self, times: [Duration; 4]) {
        for (sum, t) in self.ms.iter_mut().zip(times) {
            *sum += t.as_secs_f64() * 1000.0;
        }
        self.frames += 1;
    }

    /// The averages so far, starting over.
    fn take(&mut self) -> Phases {
        let n = f64::from(self.frames.max(1));
        let [upload, acquire, draw, present] = self.ms.map(|ms| ms / n);
        *self = Self::default();
        Phases {
            upload,
            acquire,
            draw,
            present,
        }
    }
}

/// [`GpuInfo`] for the page.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Adapter {
    backend: String,
    name: String,
    device_type: String,
    driver: String,
}

impl From<GpuInfo> for Adapter {
    fn from(i: GpuInfo) -> Self {
        Self {
            backend: i.backend,
            name: i.name,
            device_type: i.device_type,
            driver: i.driver,
        }
    }
}

/// [`FrameSummary`] for the page.
#[derive(Clone, Copy, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Frames {
    frames: u64,
    uploads: u64,
    fps: f64,
    interval_ms: f64,
    interval_p95_ms: f64,
    interval_max_ms: f64,
    cost_ms: f64,
    cost_p95_ms: f64,
}

impl From<FrameSummary> for Frames {
    fn from(s: FrameSummary) -> Self {
        Self {
            frames: s.frames,
            uploads: s.uploads,
            fps: s.fps,
            interval_ms: s.interval_ms,
            interval_p95_ms: s.interval_p95_ms,
            interval_max_ms: s.interval_max_ms,
            cost_ms: s.cost_ms,
            cost_p95_ms: s.cost_p95_ms,
        }
    }
}

/// The status, shared between the render thread and the commands, and the backends to use.
pub struct Shared {
    status: Mutex<Status>,
    backends: Option<wgpu::Backends>,
}

impl Shared {
    /// Not started yet. `backends` limits the GPU backends (else every one the platform has).
    pub fn new(method: &str, backends: Option<wgpu::Backends>) -> Self {
        let clip = TestVideo::full_hd();
        Self {
            status: Mutex::new(Status {
                method: method.into(),
                backends: backends.map(|b| format!("{b:?}")),
                clip: (clip.width, clip.height, clip.fps),
                playing: true,
                ..Default::default()
            }),
            backends,
        }
    }

    /// A wgpu instance with the platform's settings (`adjust`), limited to the backends asked for.
    pub fn instance_with(&self, adjust: impl FnOnce(&mut wgpu::InstanceDescriptor)) -> wgpu::Instance {
        let backends = self.backends;
        jamcut_render::Gpu::instance_with(|desc| {
            adjust(desc);
            if let Some(b) = backends {
                desc.backends = b;
            }
        })
    }

    /// [`Self::instance_with`] without platform settings.
    #[cfg_attr(windows, allow(dead_code))]
    pub fn instance(&self) -> wgpu::Instance {
        self.instance_with(|_| {})
    }

    /// A copy for the page.
    pub fn status(&self) -> Status {
        self.status.lock().map(|s| s.clone()).unwrap_or_default()
    }

    /// Records why the preview could not start or stopped.
    pub fn fail(&self, error: impl Into<String>) {
        let error = error.into();
        eprintln!("preview: {error}");
        self.update(|s| s.error = Some(error));
    }

    /// Changes the status.
    pub fn update(&self, f: impl FnOnce(&mut Status)) {
        if let Ok(mut s) = self.status.lock() {
            f(&mut s);
        }
    }
}

/// Starts the render thread on `target`.
pub fn spawn(target: Target, rx: Receiver<Msg>, shared: std::sync::Arc<Shared>) {
    let thread = std::thread::Builder::new().name("preview".into()).spawn({
        let shared = shared.clone();
        move || {
            let result = match target {
                Target::Surface {
                    instance,
                    surface,
                    size,
                    origin,
                } => run_surface(instance, surface, size, origin, &rx, &shared),
                Target::Frames(sink) => run_frames(sink, &rx, &shared),
            };
            if let Err(e) = result {
                shared.fail(e);
            }
        }
    });
    if let Err(e) = thread {
        shared.fail(format!("no render thread: {e}"));
    }
}

/// The clip's clock: which frame is due, and whether it is new.
struct Player {
    clip: TestVideo,
    playing: bool,
    position: f64,
    last: Instant,
    shown: Option<u64>,
}

impl Player {
    fn new() -> Self {
        Self {
            clip: TestVideo::full_hd(),
            playing: true,
            position: 0.0,
            last: Instant::now(),
            shown: None,
        }
    }

    /// Uploads the frame that is due, if it is not on the GPU yet.
    fn tick(&mut self, gpu: &jamcut_render::Gpu, layer: &mut VideoLayer, stats: &mut FrameStats) {
        let now = Instant::now();
        if self.playing {
            self.position += (now - self.last).as_secs_f64();
        }
        self.last = now;
        let index = self.clip.index_at(self.position);
        if self.shown != Some(index) {
            layer.upload(&gpu.device, &gpu.queue, &self.clip.frame(index));
            self.shown = Some(index);
            stats.uploads += 1;
        }
    }
}

/// Fewer than this between frames means presenting did not wait for the display (some platforms
/// do not block when the window is hidden): the loop then waits, so it does not spin.
const MIN_FRAME: Duration = Duration::from_millis(8);

fn run_surface(
    instance: wgpu::Instance,
    surface: wgpu::Surface<'static>,
    size: (u32, u32),
    origin: (f64, f64),
    rx: &Receiver<Msg>,
    shared: &Shared,
) -> Result<(), String> {
    let gpu = jamcut_render::Gpu::new(instance, Some(&surface)).map_err(|e| e.to_string())?;
    let caps = surface.get_capabilities(&gpu.adapter);
    // Video values are already gamma encoded: a plain 8-bit format takes them as they are.
    let format = caps
        .formats
        .iter()
        .copied()
        .find(|f| matches!(f, wgpu::TextureFormat::Bgra8Unorm | wgpu::TextureFormat::Rgba8Unorm))
        .or_else(|| caps.formats.first().copied())
        .ok_or("the surface offers no format")?;
    let alpha_mode = if caps.alpha_modes.contains(&wgpu::CompositeAlphaMode::Opaque) {
        wgpu::CompositeAlphaMode::Opaque
    } else {
        caps.alpha_modes
            .first()
            .copied()
            .unwrap_or(wgpu::CompositeAlphaMode::Auto)
    };
    let mut config = wgpu::SurfaceConfiguration {
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        format,
        width: size.0.max(1),
        height: size.1.max(1),
        present_mode: wgpu::PresentMode::Fifo,
        desired_maximum_frame_latency: 2,
        alpha_mode,
        color_space: wgpu::SurfaceColorSpace::Auto,
        view_formats: vec![],
    };
    surface.configure(&gpu.device, &config);
    let mut layer = VideoLayer::new(&gpu.device, format);
    let mut player = Player::new();
    let mut stats = FrameStats::default();
    let mut phases = PhaseSums::default();
    let mut css: Option<(CssRect, f64)> = None;
    shared.update(|s| {
        s.ready = true;
        s.gpu = Some(gpu.info().into());
        s.surface = Some(format!("{format:?}, {alpha_mode:?}, Fifo"));
        s.size = (config.width, config.height);
        s.origin = origin;
    });
    let started = Instant::now();
    let mut last_frame = Instant::now();
    loop {
        let mut reconfigure = false;
        loop {
            match rx.try_recv() {
                Ok(Msg::Area(rect, scale)) => css = Some((rect, scale)),
                Ok(Msg::Resize(w, h)) if w > 0 && h > 0 => {
                    (config.width, config.height) = (w, h);
                    reconfigure = true;
                }
                Ok(Msg::Resize(..)) => {}
                Ok(Msg::Play(p)) => {
                    player.playing = p;
                    stats.restart_window();
                }
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return Ok(()),
            }
        }
        if reconfigure {
            surface.configure(&gpu.device, &config);
            shared.update(|s| s.size = (config.width, config.height));
        }
        let area = css.map(|(r, scale)| Rect {
            x: (r.x * scale + origin.0) as f32,
            y: (r.y * scale + origin.1) as f32,
            width: (r.width * scale) as f32,
            height: (r.height * scale) as f32,
        });
        let t0 = Instant::now();
        player.tick(&gpu, &mut layer, &mut stats);
        let t1 = Instant::now();
        let frame = match surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(f) => f,
            wgpu::CurrentSurfaceTexture::Suboptimal(f) => {
                reconfigure = true;
                f
            }
            wgpu::CurrentSurfaceTexture::Outdated | wgpu::CurrentSurfaceTexture::Lost => {
                surface.configure(&gpu.device, &config);
                continue;
            }
            wgpu::CurrentSurfaceTexture::Timeout | wgpu::CurrentSurfaceTexture::Occluded => {
                std::thread::sleep(Duration::from_millis(16));
                continue;
            }
            wgpu::CurrentSurfaceTexture::Validation => return Err("the surface failed validation".into()),
        };
        let t2 = Instant::now();
        let view = frame.texture.create_view(&Default::default());
        let mut encoder = gpu.device.create_command_encoder(&Default::default());
        layer.draw(
            &gpu.queue,
            &mut encoder,
            &view,
            (config.width, config.height),
            area,
            BACKGROUND,
        );
        gpu.queue.submit([encoder.finish()]);
        let t3 = Instant::now();
        let cost = t3 - t0;
        gpu.queue.present(frame);
        phases.add([t1 - t0, t2 - t1, t3 - t2, t3.elapsed()]);
        if reconfigure {
            surface.configure(&gpu.device, &config);
        }
        stats.presented(started.elapsed().as_secs_f64() * 1000.0, cost.as_secs_f64() * 1000.0);
        if stats.frames % 15 == 0 {
            let summary = stats.summary();
            let playing = player.playing;
            let phases = phases.take();
            shared.update(|s| {
                s.frames = summary.into();
                s.phases = phases;
                s.playing = playing;
                s.area = area.map(|a| [a.x, a.y, a.width, a.height]);
            });
        }
        let spent = last_frame.elapsed();
        if spent < MIN_FRAME {
            std::thread::sleep(MIN_FRAME - spent);
        }
        last_frame = Instant::now();
    }
}

/// Linux: draws into a texture the size of the preview's area, reads it back and hands it over,
/// about 60 times a second.
fn run_frames(mut sink: Box<dyn FnMut(Frame) + Send>, rx: &Receiver<Msg>, shared: &Shared) -> Result<(), String> {
    let gpu = jamcut_render::Gpu::new(shared.instance(), None).map_err(|e| e.to_string())?;
    let mut layer = VideoLayer::new(&gpu.device, Offscreen::FORMAT);
    let mut player = Player::new();
    let mut stats = FrameStats::default();
    let mut phases = PhaseSums::default();
    let mut target: Option<Offscreen> = None;
    let mut css: Option<(CssRect, f64)> = None;
    shared.update(|s| {
        s.ready = true;
        s.gpu = Some(gpu.info().into());
        s.surface = Some(format!("{:?} texture, read back", Offscreen::FORMAT));
    });
    let started = Instant::now();
    let period = Duration::from_secs_f64(1.0 / 60.0);
    let mut next = Instant::now();
    loop {
        loop {
            match rx.try_recv() {
                Ok(Msg::Area(rect, scale)) => css = Some((rect, scale)),
                Ok(Msg::Play(p)) => {
                    player.playing = p;
                    stats.restart_window();
                }
                Ok(Msg::Resize(..)) => {}
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return Ok(()),
            }
        }
        if let Some((rect, scale)) = css.filter(|(r, _)| r.width >= 1.0 && r.height >= 1.0) {
            let size = (
                (rect.width * scale).round() as u32,
                (rect.height * scale).round() as u32,
            );
            if target.as_ref().is_none_or(|t| t.size() != size) {
                target = Some(Offscreen::new(&gpu.device, size.0, size.1, PixelOrder::Bgra));
                shared.update(|s| s.size = size);
            }
            let Some(t) = &target else { continue };
            let t0 = Instant::now();
            player.tick(&gpu, &mut layer, &mut stats);
            let t1 = Instant::now();
            let whole = Rect {
                x: 0.0,
                y: 0.0,
                width: size.0 as f32,
                height: size.1 as f32,
            };
            let pixels = t.render(&gpu.device, &gpu.queue, &layer, Some(whole), BACKGROUND)?;
            let t2 = Instant::now();
            let cost = t2 - t0;
            sink(Frame {
                width: size.0,
                height: size.1,
                pixels,
                area: rect,
                scale,
            });
            phases.add([t1 - t0, Duration::ZERO, t2 - t1, t2.elapsed()]);
            stats.presented(started.elapsed().as_secs_f64() * 1000.0, cost.as_secs_f64() * 1000.0);
            if stats.frames % 15 == 0 {
                let summary = stats.summary();
                let playing = player.playing;
                let phases = phases.take();
                shared.update(|s| {
                    s.frames = summary.into();
                    s.phases = phases;
                    s.playing = playing;
                    s.area = Some([0.0, 0.0, size.0 as f32, size.1 as f32]);
                });
            }
        }
        next += period;
        let now = Instant::now();
        if next > now {
            std::thread::sleep(next - now);
        } else {
            next = now;
        }
    }
}
