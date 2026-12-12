//! Drawing into a texture and reading it back: for exports, tests, and platforms where the preview
//! cannot get a window surface under the webview (Linux, R0.3), so the frame is handed to the
//! toolkit instead.

use crate::video::{PixelOrder, Rect, VideoLayer};

/// A texture of fixed size plus a buffer to read it back through.
pub struct Offscreen {
    width: u32,
    height: u32,
    order: PixelOrder,
    padded_row: u32,
    texture: wgpu::Texture,
    view: wgpu::TextureView,
    buffer: wgpu::Buffer,
}

impl Offscreen {
    /// The format offscreen frames use. RGBA, because every backend can render to it: OpenGL ES
    /// drivers may not render to BGRA (the Android emulator's does not), and WebGL2 never does.
    /// For BGRA pixels the shader swaps the channels ([`PixelOrder::Bgra`]).
    pub const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;

    /// A `width` by `height` target whose pixels come back in `order`.
    pub fn new(device: &wgpu::Device, width: u32, height: u32, order: PixelOrder) -> Self {
        let (width, height) = (width.max(1), height.max(1));
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("offscreen"),
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: Self::FORMAT,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
            texture_binding_view_dimension: None,
        });
        let view = texture.create_view(&Default::default());
        let padded_row = (width * 4).next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT);
        let buffer = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("offscreen readback"),
            size: u64::from(padded_row) * u64::from(height),
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        Self {
            width,
            height,
            order,
            padded_row,
            texture,
            view,
            buffer,
        }
    }

    /// Width and height in pixels.
    pub fn size(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    /// Draws `layer` (background plus the frame in `area`) and returns the pixels as tightly packed
    /// rows in the target's order, waiting for the GPU.
    pub fn render(
        &self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        layer: &VideoLayer,
        area: Option<Rect>,
        background: [u8; 3],
    ) -> Result<Vec<u8>, String> {
        let mut encoder = device.create_command_encoder(&Default::default());
        layer.record(
            queue,
            &mut encoder,
            &self.view,
            (self.width, self.height),
            area,
            background,
            self.order,
        );
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture: &self.texture,
                mip_level: 0,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: &self.buffer,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(self.padded_row),
                    rows_per_image: Some(self.height),
                },
            },
            wgpu::Extent3d {
                width: self.width,
                height: self.height,
                depth_or_array_layers: 1,
            },
        );
        queue.submit([encoder.finish()]);
        let (tx, rx) = std::sync::mpsc::channel();
        self.buffer.map_async(wgpu::MapMode::Read, .., move |r| {
            let _ = tx.send(r);
        });
        device
            .poll(wgpu::PollType::wait_indefinitely())
            .map_err(|e| e.to_string())?;
        rx.recv().map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
        let row = (self.width * 4) as usize;
        let mut out = Vec::with_capacity(row * self.height as usize);
        {
            let mapped = self.buffer.get_mapped_range(..).map_err(|e| e.to_string())?;
            for r in mapped.chunks(self.padded_row as usize).take(self.height as usize) {
                out.extend_from_slice(&r[..row]);
            }
        }
        self.buffer.unmap();
        Ok(out)
    }
}
