//! Draws a YUV 4:2:0 video frame into a rectangle of any target (a window's surface or a texture),
//! converting BT.709 limited range to RGB in the shader.

use crate::test_video::YuvFrame;

/// A rectangle in the target's pixels; it may reach past the target's edges.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    /// Left edge.
    pub x: f32,
    /// Top edge.
    pub y: f32,
    /// Width.
    pub width: f32,
    /// Height.
    pub height: f32,
}

impl Rect {
    /// The largest rectangle with the aspect ratio `width / height` that fits in `self`, centred
    /// (the video's letterbox or pillarbox inside the preview's box).
    pub fn fit(self, width: u32, height: u32) -> Rect {
        if width == 0 || height == 0 || self.width <= 0.0 || self.height <= 0.0 {
            return Rect {
                x: self.x,
                y: self.y,
                width: 0.0,
                height: 0.0,
            };
        }
        let scale = (self.width / width as f32).min(self.height / height as f32);
        let (w, h) = (width as f32 * scale, height as f32 * scale);
        Rect {
            x: self.x + (self.width - w) / 2.0,
            y: self.y + (self.height - h) / 2.0,
            width: w,
            height: h,
        }
    }

    /// The part of `self` inside a `width` by `height` target, in whole pixels, or `None`.
    pub fn clip(self, width: u32, height: u32) -> Option<(u32, u32, u32, u32)> {
        let x0 = self.x.max(0.0).floor() as u32;
        let y0 = self.y.max(0.0).floor() as u32;
        let x1 = ((self.x + self.width).ceil().max(0.0) as u32).min(width);
        let y1 = ((self.y + self.height).ceil().max(0.0) as u32).min(height);
        (x1 > x0 && y1 > y0).then(|| (x0, y0, x1 - x0, y1 - y0))
    }
}

const SHADER: &str = r#"
struct Place {
    // Where the frame goes, in target pixels: x, y, width, height.
    dst: vec4<f32>,
    // Target width and height; z is 1 when the target stores sRGB (the shader then undoes the
    // encoding the hardware will apply, because video values are already gamma encoded); w is 1
    // to write blue, green, red into an RGBA target (a BGRA readback with no CPU work).
    canvas: vec4<f32>,
};
@group(0) @binding(0) var<uniform> place: Place;
@group(0) @binding(1) var plane_y: texture_2d<f32>;
@group(0) @binding(2) var plane_u: texture_2d<f32>;
@group(0) @binding(3) var plane_v: texture_2d<f32>;
@group(0) @binding(4) var video_sampler: sampler;

struct VertexOut {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> VertexOut {
    let corner = vec2<f32>(f32(i & 1u), f32(i >> 1u));
    let px = place.dst.xy + corner * place.dst.zw;
    let ndc = vec2<f32>(px.x / place.canvas.x * 2.0 - 1.0, 1.0 - px.y / place.canvas.y * 2.0);
    var out: VertexOut;
    out.position = vec4<f32>(ndc, 0.0, 1.0);
    out.uv = corner;
    return out;
}

fn to_linear(c: vec3<f32>) -> vec3<f32> {
    let low = c / 12.92;
    let high = pow((c + vec3<f32>(0.055)) / 1.055, vec3<f32>(2.4));
    return select(high, low, c <= vec3<f32>(0.04045));
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let y = (textureSample(plane_y, video_sampler, in.uv).r - 16.0 / 255.0) * (255.0 / 219.0);
    let cb = (textureSample(plane_u, video_sampler, in.uv).r - 128.0 / 255.0) * (255.0 / 224.0);
    let cr = (textureSample(plane_v, video_sampler, in.uv).r - 128.0 / 255.0) * (255.0 / 224.0);
    var rgb = clamp(vec3<f32>(y + 1.5748 * cr, y - 0.187324 * cb - 0.468124 * cr, y + 1.8556 * cb), vec3<f32>(0.0), vec3<f32>(1.0));
    if (place.canvas.z > 0.5) {
        rgb = to_linear(rgb);
    }
    if (place.canvas.w > 0.5) {
        rgb = rgb.bgr;
    }
    return vec4<f32>(rgb, 1.0);
}
"#;

/// The byte order of pixels in a texture that is read back.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum PixelOrder {
    /// R, G, B, A, as the texture's format says.
    #[default]
    Rgba,
    /// B, G, R, A in an RGBA texture: what Cairo's `ARgb32` and most toolkits take on
    /// little-endian machines. The shader swaps the channels, so reading back costs nothing extra.
    Bgra,
}

struct Planes {
    width: u32,
    height: u32,
    y: wgpu::Texture,
    u: wgpu::Texture,
    v: wgpu::Texture,
    bind_group: wgpu::BindGroup,
}

/// The video layer: three plane textures and the pipeline that converts and places them.
pub struct VideoLayer {
    format: wgpu::TextureFormat,
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    place: wgpu::Buffer,
    planes: Option<Planes>,
}

impl VideoLayer {
    /// A layer that draws into targets of `format`.
    pub fn new(device: &wgpu::Device, format: wgpu::TextureFormat) -> Self {
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("video"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let texture = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: true },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        };
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("video"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                texture(1),
                texture(2),
                texture(3),
                wgpu::BindGroupLayoutEntry {
                    binding: 4,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("video"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("video"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleStrip,
                ..Default::default()
            },
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(format.into())],
            }),
            multiview_mask: None,
            cache: None,
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("video"),
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });
        let place = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("video place"),
            size: 32,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Self {
            format,
            pipeline,
            layout,
            sampler,
            place,
            planes: None,
        }
    }

    /// The target format this layer was made for.
    pub fn format(&self) -> wgpu::TextureFormat {
        self.format
    }

    /// The size of the last frame uploaded.
    pub fn frame_size(&self) -> Option<(u32, u32)> {
        self.planes.as_ref().map(|p| (p.width, p.height))
    }

    /// Copies a frame's planes to the GPU (new textures only when the size changes).
    pub fn upload(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, frame: &YuvFrame) {
        if self
            .planes
            .as_ref()
            .is_none_or(|p| (p.width, p.height) != (frame.width, frame.height))
        {
            self.planes = Some(self.make_planes(device, frame.width, frame.height));
        }
        let Some(p) = &self.planes else { return };
        let (cw, ch) = (frame.width / 2, frame.height / 2);
        for (texture, data, w, h) in [
            (&p.y, &frame.y, frame.width, frame.height),
            (&p.u, &frame.u, cw, ch),
            (&p.v, &frame.v, cw, ch),
        ] {
            queue.write_texture(
                wgpu::TexelCopyTextureInfo {
                    texture,
                    mip_level: 0,
                    origin: wgpu::Origin3d::ZERO,
                    aspect: wgpu::TextureAspect::All,
                },
                data,
                wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(w),
                    rows_per_image: Some(h),
                },
                wgpu::Extent3d {
                    width: w,
                    height: h,
                    depth_or_array_layers: 1,
                },
            );
        }
    }

    fn make_planes(&self, device: &wgpu::Device, width: u32, height: u32) -> Planes {
        let plane = |label, w, h| {
            device.create_texture(&wgpu::TextureDescriptor {
                label: Some(label),
                size: wgpu::Extent3d {
                    width: w,
                    height: h,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::R8Unorm,
                usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                view_formats: &[],
                texture_binding_view_dimension: None,
            })
        };
        let y = plane("video y", width, height);
        let u = plane("video u", width / 2, height / 2);
        let v = plane("video v", width / 2, height / 2);
        let view = |t: &wgpu::Texture| t.create_view(&Default::default());
        let (vy, vu, vv) = (view(&y), view(&u), view(&v));
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("video"),
            layout: &self.layout,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: self.place.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&vy),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::TextureView(&vu),
                },
                wgpu::BindGroupEntry {
                    binding: 3,
                    resource: wgpu::BindingResource::TextureView(&vv),
                },
                wgpu::BindGroupEntry {
                    binding: 4,
                    resource: wgpu::BindingResource::Sampler(&self.sampler),
                },
            ],
        });
        Planes {
            width,
            height,
            y,
            u,
            v,
            bind_group,
        }
    }

    /// Records a pass that fills `target` with `background` (sRGB bytes) and draws the last frame
    /// letterboxed into `area` (target pixels). Nothing but the background without an area or a frame.
    pub fn draw(
        &self,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        target_size: (u32, u32),
        area: Option<Rect>,
        background: [u8; 3],
    ) {
        self.record(queue, encoder, target, target_size, area, background, PixelOrder::Rgba);
    }

    /// [`Self::draw`], storing the channels in `order`.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn record(
        &self,
        queue: &wgpu::Queue,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        target_size: (u32, u32),
        area: Option<Rect>,
        background: [u8; 3],
        order: PixelOrder,
    ) {
        let swap = order == PixelOrder::Bgra;
        let srgb = self.format.has_srgb_suffix();
        let channel = |c: u8| {
            let c = f64::from(c) / 255.0;
            if !srgb {
                c
            } else if c <= 0.04045 {
                c / 12.92
            } else {
                ((c + 0.055) / 1.055).powf(2.4)
            }
        };
        let (r, b) = if swap { (2, 0) } else { (0, 2) };
        let clear = wgpu::Color {
            r: channel(background[r]),
            g: channel(background[1]),
            b: channel(background[b]),
            a: 1.0,
        };
        let dst = match (&self.planes, area) {
            (Some(p), Some(area)) => Some(area.fit(p.width, p.height)),
            _ => None,
        };
        let visible = dst.and_then(|d| d.clip(target_size.0, target_size.1).map(|clip| (d, clip)));
        if let Some((d, _)) = visible {
            let words = [
                d.x,
                d.y,
                d.width,
                d.height,
                target_size.0 as f32,
                target_size.1 as f32,
                f32::from(u8::from(srgb)),
                f32::from(u8::from(swap)),
            ];
            let bytes: Vec<u8> = words.iter().flat_map(|w| w.to_le_bytes()).collect();
            queue.write_buffer(&self.place, 0, &bytes);
        }
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("video"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(clear),
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        if let (Some((_, (x, y, w, h))), Some(p)) = (visible, &self.planes) {
            pass.set_scissor_rect(x, y, w, h);
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &p.bind_group, &[]);
            pass.draw(0..4, 0..1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fit_letterboxes_and_pillarboxes() {
        let wide = Rect {
            x: 0.0,
            y: 0.0,
            width: 400.0,
            height: 180.0,
        }
        .fit(1920, 1080);
        assert_eq!(
            wide,
            Rect {
                x: 40.0,
                y: 0.0,
                width: 320.0,
                height: 180.0
            }
        );
        let tall = Rect {
            x: 10.0,
            y: 10.0,
            width: 160.0,
            height: 160.0,
        }
        .fit(1920, 1080);
        assert_eq!(
            tall,
            Rect {
                x: 10.0,
                y: 45.0,
                width: 160.0,
                height: 90.0
            }
        );
    }

    #[test]
    fn the_shader_parses_and_validates() {
        use wgpu::naga;
        let module = naga::front::wgsl::parse_str(SHADER).unwrap_or_else(|e| panic!("{}", e.emit_to_string(SHADER)));
        naga::valid::Validator::new(naga::valid::ValidationFlags::all(), naga::valid::Capabilities::empty())
            .validate(&module)
            .unwrap_or_else(|e| panic!("{e:?}"));
    }

    #[test]
    fn clip_to_the_target() {
        let r = Rect {
            x: -10.0,
            y: 5.5,
            width: 100.0,
            height: 1000.0,
        };
        assert_eq!(r.clip(50, 200), Some((0, 5, 50, 195)));
        assert_eq!(
            Rect {
                x: 60.0,
                y: 0.0,
                width: 10.0,
                height: 10.0
            }
            .clip(50, 50),
            None
        );
    }
}
