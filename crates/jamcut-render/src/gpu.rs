//! Device setup: one `wgpu` instance, adapter, device and queue, on whatever the platform has
//! (Vulkan, Metal, DirectX 12 or OpenGL ES), with a software adapter as the last resort.

use std::fmt;

/// The GPU the preview draws with.
pub struct Gpu {
    /// The instance; surfaces for windows are made from it.
    pub instance: wgpu::Instance,
    /// The adapter in use.
    pub adapter: wgpu::Adapter,
    /// The logical device.
    pub device: wgpu::Device,
    /// Its queue.
    pub queue: wgpu::Queue,
}

/// What the adapter says about itself.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GpuInfo {
    /// Vulkan, Metal, Dx12 or Gl.
    pub backend: String,
    /// The adapter's name, for example "Apple M1" or "Microsoft Basic Render Driver".
    pub name: String,
    /// DiscreteGpu, IntegratedGpu, VirtualGpu or Cpu (a software renderer).
    pub device_type: String,
    /// Driver name and version, when the backend reports them.
    pub driver: String,
}

/// Why no GPU could be set up.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum GpuError {
    /// No adapter on any backend (none at all, or none that can draw to the given surface).
    NoAdapter(String),
    /// The adapter refused to create a device.
    Device(String),
}

impl fmt::Display for GpuError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoAdapter(e) => write!(f, "no GPU adapter: {e}"),
            Self::Device(e) => write!(f, "the GPU refused a device: {e}"),
        }
    }
}

impl std::error::Error for GpuError {}

impl Gpu {
    /// An instance with every backend the platform has. `WGPU_BACKEND` and the other `WGPU_*`
    /// variables still apply, for trying another backend without a rebuild.
    pub fn instance() -> wgpu::Instance {
        Self::instance_with(|_| {})
    }

    /// [`Self::instance`] with settings of the caller's (a presentation system, say) applied
    /// before the `WGPU_*` environment variables, which still win where they are set.
    pub fn instance_with(adjust: impl FnOnce(&mut wgpu::InstanceDescriptor)) -> wgpu::Instance {
        let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
        adjust(&mut desc);
        #[allow(unused_mut)]
        let mut desc = desc.with_env();
        // wgpu 31's Metal backend runs a probe with an indirect command buffer when it opens a
        // device, and the iOS simulator's Metal aborts the process on it (`not supported in the
        // simulator`) instead of failing it. Strict WebGPU compliance skips the probe.
        #[cfg(all(target_os = "ios", target_abi = "sim"))]
        {
            desc.flags |= wgpu::InstanceFlags::STRICT_WEBGPU_COMPLIANCE;
        }
        wgpu::Instance::new(desc)
    }

    /// Picks an adapter (one that can present to `surface`, when given) and opens a device with
    /// limits every backend meets, OpenGL ES 3.0 included.
    pub fn new(instance: wgpu::Instance, surface: Option<&wgpu::Surface<'_>>) -> Result<Self, GpuError> {
        let request = |force_fallback_adapter| {
            pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::from_env().unwrap_or(wgpu::PowerPreference::HighPerformance),
                force_fallback_adapter,
                compatible_surface: surface,
                apply_limit_buckets: false,
            }))
        };
        // A machine without a GPU (a CI runner) may only have a software adapter.
        let adapter = request(false)
            .or_else(|_| request(true))
            .map_err(|e| GpuError::NoAdapter(e.to_string()))?;
        let limits = wgpu::Limits::downlevel_webgl2_defaults().using_resolution(adapter.limits());
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            label: Some("jamcut"),
            required_limits: limits,
            ..Default::default()
        }))
        .map_err(|e| GpuError::Device(e.to_string()))?;
        Ok(Self {
            instance,
            adapter,
            device,
            queue,
        })
    }

    /// A device for drawing off screen (exports, tests).
    pub fn headless() -> Result<Self, GpuError> {
        Self::new(Self::instance(), None)
    }

    /// What the adapter is.
    pub fn info(&self) -> GpuInfo {
        let i = self.adapter.get_info();
        let driver = [i.driver.as_str(), i.driver_info.as_str()]
            .iter()
            .filter(|s| !s.is_empty())
            .copied()
            .collect::<Vec<_>>()
            .join(" ");
        GpuInfo {
            backend: format!("{:?}", i.backend),
            name: i.name,
            device_type: format!("{:?}", i.device_type),
            driver,
        }
    }
}
