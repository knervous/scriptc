//! The layer effect pass (blitz-ui layer_effects) on this machine's GPU, against the plain composite of the same layer
//! (the window's straight-alpha "over", as scriptc-host-core composites the document and the page canvas):
//! - every effect at zero strength gives the plain layer's pixels within ±1 per channel;
//! - a ripple moves a known point by the displacement its formula gives, and nothing ahead of its front;
//! - a glow reaches its radius past the box and no farther, under the layer;
//! - a dissolve or wipe at its ends is the layer whole or gone;
//! - the element's own `--layer-effect` is read from its computed custom properties.
//!
//! Skipped (passing) when no adapter is found. WGPU_BACKEND picks the backend, as for the host (dx12, vulkan).
#![cfg(feature = "gpu-vello")]

use blitz_ui::UiDocument;
use blitz_ui::gpu_paint::{GpuUiPainter, TARGET_FORMAT, element_scene};
use blitz_ui::layer_effects::{EffectDraw, EffectList, EffectTracker, FrameInputs, LayerEffects, Materials, Position, element_effect_text, has_layer_effect};
use vello::wgpu;

const BG: [u8; 4] = [20, 40, 60, 255];
const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;

/// This machine's adapter, chosen as the host chooses it (WGPU_BACKEND=dx12 or vulkan picks the backend).
fn gpu() -> Option<(wgpu::Device, wgpu::Queue)> {
    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle_from_env());
    let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default())).ok()?;
    pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default())).ok()
}

/// One GPU test at a time: nineteen devices made at once in one process hung the driver once (both backends pass
/// serially, and in parallel with fewer tests).
static GPU_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

macro_rules! need_gpu {
    () => {{
        let serial = GPU_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        match gpu() {
            Some((device, queue)) => (device, queue, serial),
            None => {
                eprintln!("no GPU adapter: skipped");
                return;
            }
        }
    }};
}

fn layer_texture(device: &wgpu::Device, w: u32, h: u32) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some("test layer"),
        size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: TARGET_FORMAT,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::COPY_DST | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
    })
}

fn target_texture(device: &wgpu::Device, w: u32, h: u32) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some("test target"),
        size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: FORMAT,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
    })
}

/// A card element painted into a layer texture the way the compositor paints one: its element scene (on the
/// document's thread) rendered by the GPU painter.
fn card_layer(device: &wgpu::Device, queue: &wgpu::Queue) -> wgpu::Texture {
    let html = r#"<html><head><style>
        body { margin: 0; background: #123; }
        #card { position: absolute; left: 10px; top: 10px; width: 150px; height: 90px; border-radius: 12px;
                background: linear-gradient(135deg, #f4c542, #b03a7a); color: white; font: 16px sans-serif;
                box-shadow: inset 0 0 0 3px rgba(255,255,255,0.6); padding: 8px; box-sizing: border-box; }
        #dot { width: 20px; height: 20px; border-radius: 50%; background: rgba(0, 200, 255, 0.5); }
    </style></head><body><div id="card">Layer <b>effects</b><div id="dot"></div></div></body></html>"#;
    let mut ui = UiDocument::new(html, "file:///tmp/", 320, 240, 1.0);
    ui.render();
    let node = blitz_dom::NodeId::from_u64(ui.by_id("card").expect("card"));
    let scene = element_scene(ui.document(), node, 1.0, 4096);
    let layer = layer_texture(device, 150, 90);
    let mut painter = GpuUiPainter::new(device, queue).expect("painter");
    painter.render_element_scenes(&[(&scene, &layer)]).expect("element render");
    layer
}

/// A layer whose texel (x, y) is (x, y, 128, 255): a read of it says where it was read from.
fn coordinate_layer(device: &wgpu::Device, queue: &wgpu::Queue, w: u32, h: u32) -> wgpu::Texture {
    let layer = layer_texture(device, w, h);
    let mut data = Vec::with_capacity((w * h * 4) as usize);
    for y in 0..h {
        for x in 0..w {
            data.extend_from_slice(&[x as u8, y as u8, 128, 255]);
        }
    }
    write(queue, &layer, &data);
    layer
}

fn solid_layer(device: &wgpu::Device, queue: &wgpu::Queue, w: u32, h: u32, rgba: [u8; 4]) -> wgpu::Texture {
    let layer = layer_texture(device, w, h);
    let data: Vec<u8> = (0..w * h).flat_map(|_| rgba).collect();
    write(queue, &layer, &data);
    layer
}

fn write(queue: &wgpu::Queue, texture: &wgpu::Texture, data: &[u8]) {
    queue.write_texture(
        texture.as_image_copy(),
        data,
        wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(texture.width() * 4), rows_per_image: Some(texture.height()) },
        wgpu::Extent3d { width: texture.width(), height: texture.height(), depth_or_array_layers: 1 },
    );
}

fn read(device: &wgpu::Device, queue: &wgpu::Queue, texture: &wgpu::Texture) -> Vec<u8> {
    let (w, h) = (texture.width(), texture.height());
    let row = (w * 4).div_ceil(256) * 256;
    let buffer = device.create_buffer(&wgpu::BufferDescriptor { label: None, size: u64::from(row * h), usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ, mapped_at_creation: false });
    let mut encoder = device.create_command_encoder(&Default::default());
    encoder.copy_texture_to_buffer(
        texture.as_image_copy(),
        wgpu::TexelCopyBufferInfo { buffer: &buffer, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: Some(h) } },
        wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
    );
    queue.submit([encoder.finish()]);
    buffer.slice(..).map_async(wgpu::MapMode::Read, |_| {});
    device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
    let mapped = buffer.slice(..).get_mapped_range().expect("mapped");
    let mut out = Vec::with_capacity((w * h * 4) as usize);
    for y in 0..h as usize {
        out.extend_from_slice(&mapped[y * row as usize..][..w as usize * 4]);
    }
    out
}

fn px(img: &[u8], w: u32, x: u32, y: u32) -> [u8; 4] {
    let i = ((y * w + x) * 4) as usize;
    [img[i], img[i + 1], img[i + 2], img[i + 3]]
}

/// The window's plain composite of a straight-alpha texture into a viewport (scriptc-host-core window.rs: a triangle
/// over the viewport, the texture sampled bilinear, straight-alpha "over").
struct Plain {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
}

impl Plain {
    fn new(device: &wgpu::Device) -> Plain {
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("plain"),
            source: wgpu::ShaderSource::Wgsl(
                "@group(0) @binding(0) var t: texture_2d<f32>;
                 @group(0) @binding(1) var s: sampler;
                 struct V { @builtin(position) p: vec4<f32>, @location(0) uv: vec2<f32> };
                 @vertex fn vs(@builtin(vertex_index) i: u32) -> V {
                   let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
                   var o: V; o.p = vec4<f32>(uv * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0), 0.0, 1.0); o.uv = uv; return o;
                 }
                 @fragment fn fs(v: V) -> @location(0) vec4<f32> { return textureSample(t, s, v.uv); }"
                    .into(),
            ),
        });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: None,
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: true }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry { binding: 1, visibility: wgpu::ShaderStages::FRAGMENT, ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering), count: None },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(&layout)], immediate_size: 0 });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("plain"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState { module: &shader, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState { format: FORMAT, blend: Some(wgpu::BlendState::ALPHA_BLENDING), write_mask: wgpu::ColorWrites::ALL })],
            }),
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor { mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, ..Default::default() });
        Plain { pipeline, layout, sampler }
    }

    /// `layer` over the background at the viewport (x, y, w, h).
    fn composite(&self, device: &wgpu::Device, queue: &wgpu::Queue, target: &wgpu::Texture, layer: &wgpu::Texture, at: [f32; 4]) -> Vec<u8> {
        let view = layer.create_view(&Default::default());
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &self.layout,
            entries: &[wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&view) }, wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&self.sampler) }],
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        {
            let tv = target.create_view(&Default::default());
            let mut pass = begin(&mut encoder, &tv);
            pass.set_viewport(at[0], at[1], at[2], at[3], 0.0, 1.0);
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &group, &[]);
            pass.draw(0..3, 0..1);
        }
        queue.submit([encoder.finish()]);
        read(device, queue, target)
    }
}

/// The window's compositor-layer composite (scriptc-host-core compositor_layers.rs `LayerPipeline`): a quad of the
/// texture under its transform, its alpha times the opacity and the clip's coverage of each pixel, straight-alpha "over".
struct LayerComposite {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
}

impl LayerComposite {
    const SHADER: &str = "\
struct P { m: vec4<f32>, t: vec4<f32>, clip: vec4<f32>, o: vec4<f32> };
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> p: P;
struct V { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let corner = vec2<f32>(f32(i & 1u), f32((i >> 1u) & 1u));
  let px = corner * p.t.zw;
  let dev = vec2<f32>(p.m.x * px.x + p.m.z * px.y + p.t.x, p.m.y * px.x + p.m.w * px.y + p.t.y);
  var o: V;
  o.pos = vec4<f32>(dev.x / p.o.y * 2.0 - 1.0, 1.0 - dev.y / p.o.z * 2.0, 0.0, 1.0);
  o.uv = corner;
  return o;
}
@fragment fn fs(v: V) -> @location(0) vec4<f32> {
  var c = textureSample(tex, samp, v.uv);
  let x = clamp(min(v.pos.x + 0.5, p.clip.z) - max(v.pos.x - 0.5, p.clip.x), 0.0, 1.0);
  let y = clamp(min(v.pos.y + 0.5, p.clip.w) - max(v.pos.y - 0.5, p.clip.y), 0.0, 1.0);
  c.a = c.a * p.o.x * x * y;
  return c;
}
";

    fn new(device: &wgpu::Device) -> LayerComposite {
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("layer composite"), source: wgpu::ShaderSource::Wgsl(Self::SHADER.into()) });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: None,
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: true }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry { binding: 1, visibility: wgpu::ShaderStages::FRAGMENT, ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering), count: None },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None },
                    count: None,
                },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(&layout)], immediate_size: 0 });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("layer composite"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState { module: &module, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState { format: FORMAT, blend: Some(wgpu::BlendState::ALPHA_BLENDING), write_mask: wgpu::ColorWrites::ALL })],
            }),
            primitive: wgpu::PrimitiveState { topology: wgpu::PrimitiveTopology::TriangleStrip, ..Default::default() },
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor { mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, ..Default::default() });
        LayerComposite { pipeline, layout, sampler }
    }

    fn composite(&self, device: &wgpu::Device, queue: &wgpu::Queue, target: &wgpu::Texture, layer: &wgpu::Texture, transform: [f32; 6], clip: [f32; 4], opacity: f32) -> Vec<u8> {
        let params: [f32; 16] = [
            transform[0], transform[1], transform[2], transform[3],
            transform[4], transform[5], layer.width() as f32, layer.height() as f32,
            clip[0], clip[1], clip[2], clip[3],
            opacity, target.width() as f32, target.height() as f32, 0.0,
        ];
        let bytes: Vec<u8> = params.iter().flat_map(|v| v.to_le_bytes()).collect();
        let buffer = device.create_buffer(&wgpu::BufferDescriptor { label: None, size: 64, usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
        queue.write_buffer(&buffer, 0, &bytes);
        let view = layer.create_view(&Default::default());
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &self.layout,
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&view) },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&self.sampler) },
                wgpu::BindGroupEntry { binding: 2, resource: buffer.as_entire_binding() },
            ],
        });
        let mut encoder = device.create_command_encoder(&Default::default());
        {
            let tv = target.create_view(&Default::default());
            let mut pass = begin(&mut encoder, &tv);
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &group, &[]);
            pass.draw(0..4, 0..1);
        }
        queue.submit([encoder.finish()]);
        read(device, queue, target)
    }
}

fn begin<'e>(encoder: &'e mut wgpu::CommandEncoder, view: &wgpu::TextureView) -> wgpu::RenderPass<'e> {
    let c = |v: u8| f64::from(v) / 255.0;
    encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some("test composite"),
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view,
            depth_slice: None,
            resolve_target: None,
            ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color { r: c(BG[0]), g: c(BG[1]), b: c(BG[2]), a: c(BG[3]) }), store: wgpu::StoreOp::Store },
        })],
        depth_stencil_attachment: None,
        timestamp_writes: None,
        occlusion_query_set: None,
        multiview_mask: None,
    })
}

/// The layer drawn through the effect pass over the background.
#[allow(clippy::too_many_arguments)]
fn effected(device: &wgpu::Device, queue: &wgpu::Queue, fx: &mut LayerEffects, target: &wgpu::Texture, layer: &wgpu::Texture, transform: [f32; 6], effects: &EffectList, time: f32) -> Vec<u8> {
    let size = (target.width(), target.height());
    let draw = EffectDraw { key: 1, layer, content_version: 1, transform, opacity: 1.0, scale: 1.0, time, effects, inputs: blitz_ui::layer_effects::FrameInputs::default(), bounds: None, clip: None };
    let mut encoder = device.create_command_encoder(&Default::default());
    let prepared = fx.prepare(device, queue, &mut encoder, size, &[draw]);
    {
        let tv = target.create_view(&Default::default());
        let mut pass = begin(&mut encoder, &tv);
        fx.draw(&mut pass, &prepared[0], size);
    }
    queue.submit([encoder.finish()]);
    read(device, queue, target)
}

/// The largest per-channel difference, and where.
fn max_diff(a: &[u8], b: &[u8], w: u32) -> (u8, u32, u32) {
    max_diff_where(a, b, w, |_, _| true)
}

/// [`max_diff`] over the pixels `keep` takes.
fn max_diff_where(a: &[u8], b: &[u8], w: u32, keep: impl Fn(u32, u32) -> bool) -> (u8, u32, u32) {
    let mut worst = (0u8, 0u32, 0u32);
    for (i, (x, y)) in a.iter().zip(b).enumerate() {
        let p = (i / 4) as u32;
        let d = x.abs_diff(*y);
        if d > worst.0 && keep(p % w, p / w) {
            worst = (d, p % w, p / w);
        }
    }
    worst
}

/// Whether pixel (x, y) straddles an edge of the box (bx, by, bw, bh): its square overlaps the box without lying inside
/// it. Which of those the window's plain composite draws is the backend's: it sets the box as its viewport, and the
/// viewport's implicit scissor is rounded to whole pixels its own way (Vulkan on an RTX 4060 draws the row and column
/// the box only touches, the edge texel stretched over them; DX12 leaves out a row the box covers three quarters of).
/// The effect pass covers by pixel centres, as a transformed quad must.
fn straddles(x: u32, y: u32, [bx, by, bw, bh]: [f32; 4]) -> bool {
    let (x0, y0, x1, y1) = (x as f32, y as f32, x as f32 + 1.0, y as f32 + 1.0);
    let overlaps = x0 < bx + bw && x1 > bx && y0 < by + bh && y1 > by;
    let inside = x0 >= bx && x1 <= bx + bw && y0 >= by && y1 <= by + bh;
    overlaps && !inside
}

#[test]
fn zero_strength_is_the_plain_layer() {
    let (device, queue, _serial) = need_gpu!();
    let layer = card_layer(&device, &queue);
    let target = target_texture(&device, 320, 240);
    let plain = Plain::new(&device);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let zero = [
        "none",
        "ripple(30% 40%, 0px)",
        "ripple(30% 40%, 6px, 48px, 400px, 500ms)", // read at 2 s: it has died away
        "glow(gold, 0px)",
        "glow(gold, 12px, 0)",
        "glow(transparent, 12px)",
        "dissolve(0)",
        "dissolve(in 300ms, 0.1, orange)", // whole after 300 ms
        "wipe(0)",
        "wipe(0%, 45deg, 0px)",
        "ripple(50% 50%, 0px) glow(red, 8px, 0) dissolve(0)",
    ];
    // Whole device pixels (every pixel of the target compared), then fractional placements (both bilinear at the same
    // texel coordinates; every pixel but the ring that straddles the box's edges, see `straddles`).
    for (x, y) in [(37.0f32, 41.0f32), (37.5, 41.25), (37.75, 41.75)] {
        let at = [x, y, 150.0, 90.0];
        let whole = x.fract() == 0.0 && y.fract() == 0.0;
        let reference = plain.composite(&device, &queue, &target, &layer, at);
        let w = target.width();
        // The card is there at all (not a blank layer compared with a blank layer).
        let centre = px(&reference, w, x as u32 + 75, y as u32 + 45);
        assert_ne!(centre, BG, "the card should be painted");
        for text in zero {
            let effects = EffectList::parse(text).unwrap();
            let got = effected(&device, &queue, &mut fx, &target, &layer, [1.0, 0.0, 0.0, 1.0, x, y], &effects, 2.0);
            let (d, dx, dy) = max_diff_where(&got, &reference, w, |px, py| whole || !straddles(px, py, at));
            assert!(d <= 1, "{text} at ({x}, {y}): off by {d} at ({dx}, {dy}): {:?} against {:?}", px(&got, w, dx, dy), px(&reference, w, dx, dy));
        }
    }
}

#[test]
fn zero_strength_is_the_windows_layer_composite() {
    let (device, queue, _serial) = need_gpu!();
    let layer = card_layer(&device, &queue);
    let target = target_texture(&device, 320, 240);
    let reference = LayerComposite::new(&device);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let w = target.width();
    // Whole pixels; a fractional move under a fractional clip at an opacity; a scale with a rotation.
    let (c, s) = (0.2f32.cos(), 0.2f32.sin());
    let cases: [([f32; 6], [f32; 4], f32); 3] = [
        ([1.0, 0.0, 0.0, 1.0, 40.0, 30.0], [0.0, 0.0, 320.0, 240.0], 1.0),
        ([1.0, 0.0, 0.0, 1.0, 40.37, 30.61], [52.25, 41.5, 170.75, 101.4], 0.7),
        ([1.2 * c, 1.2 * s, -1.2 * s, 1.2 * c, 90.0, 20.0], [10.0, 10.0, 300.0, 220.0], 0.9),
    ];
    for text in ["none", "ripple(30% 40%, 0px)", "glow(gold, 12px, 0)", "dissolve(0)", "wipe(0, 30deg, 0px)"] {
        let effects = EffectList::parse(text).unwrap();
        for (transform, clip, opacity) in cases {
            let want = reference.composite(&device, &queue, &target, &layer, transform, clip, opacity);
            let d = EffectDraw { key: 4, layer: &layer, content_version: 1, transform, opacity, scale: 1.0, time: 0.0, effects: &effects, inputs: blitz_ui::layer_effects::FrameInputs::default(), bounds: None, clip: Some(clip) };
            let mut encoder = device.create_command_encoder(&Default::default());
            let prepared = fx.prepare(&device, &queue, &mut encoder, (target.width(), target.height()), &[d]);
            {
                let tv = target.create_view(&Default::default());
                let mut pass = begin(&mut encoder, &tv);
                fx.draw(&mut pass, &prepared[0], (target.width(), target.height()));
            }
            queue.submit([encoder.finish()]);
            let got = read(&device, &queue, &target);
            let (d, x, y) = max_diff(&got, &want, w);
            assert!(d <= 1, "{text} under {transform:?}, clip {clip:?}, opacity {opacity}: off by {d} at ({x}, {y}): {:?} against {:?}", px(&got, w, x, y), px(&want, w, x, y));
        }
    }
}

#[test]
fn a_scaled_layer_matches_the_plain_scaled_blit() {
    let (device, queue, _serial) = need_gpu!();
    let layer = card_layer(&device, &queue);
    let target = target_texture(&device, 400, 260);
    let plain = Plain::new(&device);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let reference = plain.composite(&device, &queue, &target, &layer, [20.0, 30.0, 300.0, 180.0]);
    let got = effected(&device, &queue, &mut fx, &target, &layer, [2.0, 0.0, 0.0, 2.0, 20.0, 30.0], &EffectList::default(), 0.0);
    let (d, x, y) = max_diff(&got, &reference, target.width());
    assert!(d <= 1, "scaled: off by {d} at ({x}, {y})");
}

/// The ripple's displacement at `p` (texels), as layer_effects.wgsl computes it: the read is moved from `p` back
/// along the ray from the centre by the packet's height there, pinned near the box's edges.
fn ripple_read(p: (f32, f32), c: (f32, f32), amplitude: f32, wavelength: f32, front: f32, pin: f32, size: (f32, f32)) -> (f32, f32) {
    let to = (p.0 - c.0, p.1 - c.1);
    let r = (to.0 * to.0 + to.1 * to.1).sqrt();
    let behind = (front - r) / wavelength;
    let height = amplitude * (std::f32::consts::TAU * behind).sin() * (-2.0 * behind * behind).exp();
    let inset = p.0.min(p.1).min(size.0 - p.0).min(size.1 - p.1);
    let k = (inset / pin.max(1.0)).clamp(0.0, 1.0);
    (p.0 - to.0 / r * height * k, p.1 - to.1 / r * height * k)
}

#[test]
fn a_ripple_moves_a_known_point() {
    let (device, queue, _serial) = need_gpu!();
    let (lw, lh) = (240u32, 160u32);
    let layer = coordinate_layer(&device, &queue, lw, lh);
    let target = target_texture(&device, 300, 220);
    let mut fx = LayerEffects::new(&device, FORMAT);
    // Centre (60, 80), amplitude 10 px, wavelength 40 px, 200 px/s, 2 s: at 0.25 s the front is at 50 px and the
    // envelope (1 - 0.125)^2 = 0.765625, so the amplitude now is 7.65625 px.
    let effects = EffectList::parse("ripple(60px 80px, 10px, 40px, 200px, 2s)").unwrap();
    let t = 0.25;
    let s = effects.state(t, 1.0, [0.0, 0.0, lw as f32, lh as f32]);
    assert_eq!(s.ripple, [60.0, 80.0, 7.65625, 40.0]);
    assert_eq!(s.ripple_front, 50.0);
    let (ox, oy) = (20u32, 30u32);
    let img = effected(&device, &queue, &mut fx, &target, &layer, [1.0, 0.0, 0.0, 1.0, ox as f32, oy as f32], &effects, t);
    let w = target.width();
    // A point on the ray to the right of the centre, a quarter wavelength behind the front: the crest, read from
    // about 6.75 px nearer the centre.
    let check = |lx: u32, ly: u32| {
        let p = (lx as f32 + 0.5, ly as f32 + 0.5);
        let q = ripple_read(p, (60.0, 80.0), s.ripple[2], 40.0, s.ripple_front, s.ripple_pin, (lw as f32, lh as f32));
        let got = px(&img, w, ox + lx, oy + ly);
        // A bilinear read of the coordinate texture at q gives q - 0.5 in each channel.
        let want = (q.0 - 0.5, q.1 - 0.5);
        assert!((f32::from(got[0]) - want.0).abs() <= 1.0 && (f32::from(got[1]) - want.1).abs() <= 1.0, "at ({lx}, {ly}): read ({}, {}), want ({:.2}, {:.2}) (moved {:.2}, {:.2})", got[0], got[1], want.0, want.1, q.0 - p.0, q.1 - p.1);
        (q.0 - p.0, q.1 - p.1)
    };
    let moved = check(60 + 40, 80);
    assert!(moved.0 < -6.0 && moved.1.abs() < 0.2, "the crest moves the read about 6.75 px inward, got {moved:?}");
    // Up and to the left, on a diagonal, and in a trough.
    check(60 - 28, 80 - 28);
    check(60 + 50, 80 + 10);
    // Far ahead of the front nothing moves.
    for (lx, ly) in [(220u32, 20u32), (230, 150), (200, 100)] {
        let got = px(&img, w, ox + lx, oy + ly);
        assert_eq!((got[0], got[1]), (lx as u8, ly as u8), "ahead of the front at ({lx}, {ly})");
    }
    // Outside the layer's box: the background.
    assert_eq!(px(&img, w, ox - 2, oy + 20), BG);
    assert_eq!(px(&img, w, ox + lw + 3, oy + 20), BG);
}

#[test]
fn a_glow_reaches_its_radius_under_the_layer() {
    let (device, queue, _serial) = need_gpu!();
    let layer = solid_layer(&device, &queue, 60, 40, [255, 255, 255, 255]);
    let target = target_texture(&device, 300, 240);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let (ox, oy) = (120u32, 100u32);
    let w = target.width();
    // A 20 px glow (its mask at half resolution) and a 6 px one (full resolution).
    for (radius, mid_at) in [(20u32, 10u32), (6, 3)] {
        let effects = EffectList::parse(&format!("glow(rgb(255 0 0), {radius}px, 1.5)")).unwrap();
        let img = effected(&device, &queue, &mut fx, &target, &layer, [1.0, 0.0, 0.0, 1.0, ox as f32, oy as f32], &effects, 0.0);
        // Inside: the layer (opaque) unchanged.
        assert_eq!(px(&img, w, ox + 30, oy + 20), [255, 255, 255, 255]);
        assert_eq!(px(&img, w, ox, oy), [255, 255, 255, 255]);
        // Just past the right edge: red over the background.
        let near = px(&img, w, ox + 60 + 1, oy + 20);
        assert!(near[0] > 80 && near[1] < BG[1] && near[2] < BG[2], "{radius} px glow next to the box: {near:?}");
        // Fainter farther out, and nothing past the radius.
        let mid = px(&img, w, ox + 60 + mid_at, oy + 20);
        assert!(mid[0] < near[0] && mid[0] > BG[0], "{radius} px glow at {mid_at} px: {mid:?}");
        let r = radius + 1;
        for (x, y) in [(ox + 60 + r, oy + 20), (ox - r - 1, oy + 20), (ox + 30, oy - r - 1), (ox + 30, oy + 40 + r), (5, 5), (295, 235)] {
            assert_eq!(px(&img, w, x, y), BG, "{radius} px glow past its radius at ({x}, {y})");
        }
    }
    // The mask is made once for a layer that is not repainted, and again when it is.
    let effects = EffectList::parse("glow(rgb(255 0 0), 20px, 1.5)").unwrap();
    let draw = |fx: &mut LayerEffects, version: u64| {
        let d = EffectDraw { key: 1, layer: &layer, content_version: version, transform: [1.0, 0.0, 0.0, 1.0, ox as f32, oy as f32], opacity: 1.0, scale: 1.0, time: 0.0, effects: &effects, inputs: blitz_ui::layer_effects::FrameInputs::default(), bounds: None, clip: None };
        let mut encoder = device.create_command_encoder(&Default::default());
        let _ = fx.prepare(&device, &queue, &mut encoder, (300, 240), &[d]);
        queue.submit([encoder.finish()]);
    };
    draw(&mut fx, 1);
    let built = fx.masks_built;
    draw(&mut fx, 1);
    assert_eq!(fx.masks_built, built, "the glow mask is reused across frames");
    draw(&mut fx, 2);
    assert_eq!(fx.masks_built, built + 1, "a repainted layer's mask is made again");
}

#[test]
fn transitions_at_their_ends() {
    let (device, queue, _serial) = need_gpu!();
    let layer = solid_layer(&device, &queue, 100, 60, [200, 100, 50, 255]);
    let target = target_texture(&device, 200, 120);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let (ox, oy) = (50u32, 30u32);
    let w = target.width();
    let at = |text: &str, t: f32, fx: &mut LayerEffects| effected(&device, &queue, fx, &target, &layer, [1.0, 0.0, 0.0, 1.0, ox as f32, oy as f32], &EffectList::parse(text).unwrap(), t);
    let count = |img: &[u8]| {
        let mut layer_px = 0;
        let mut bg_px = 0;
        for y in oy..oy + 60 {
            for x in ox..ox + 100 {
                match px(img, w, x, y) {
                    [200, 100, 50, 255] => layer_px += 1,
                    p if p == BG => bg_px += 1,
                    _ => {}
                }
            }
        }
        (layer_px, bg_px)
    };
    // Gone.
    assert_eq!(count(&at("dissolve(1)", 0.0, &mut fx)), (0, 6000));
    assert_eq!(count(&at("dissolve(out 200ms)", 0.5, &mut fx)), (0, 6000));
    assert_eq!(count(&at("wipe(1)", 0.0, &mut fx)), (0, 6000));
    // Half way: some of each.
    let (l, b) = count(&at("dissolve(0.5, 0)", 0.0, &mut fx));
    assert!(l > 600 && b > 600, "dissolve half way: {l} layer, {b} background");
    // A hard wipe left to right, half way: the left half gone, the right half whole.
    let img = at("wipe(0.5, 90deg, 0px)", 0.0, &mut fx);
    for y in [oy + 5, oy + 30, oy + 55] {
        assert_eq!(px(&img, w, ox + 10, y), BG);
        assert_eq!(px(&img, w, ox + 48, y), BG);
        assert_eq!(px(&img, w, ox + 52, y), [200, 100, 50, 255]);
        assert_eq!(px(&img, w, ox + 90, y), [200, 100, 50, 255]);
    }
    // Upward (0deg): the bottom goes first.
    let img = at("wipe(0.5, 0deg, 0px)", 0.0, &mut fx);
    assert_eq!(px(&img, w, ox + 50, oy + 50), BG);
    assert_eq!(px(&img, w, ox + 50, oy + 10), [200, 100, 50, 255]);
    // Across the element's border box where the texture holds more (a shadow): the box is x 20..60 of the texture's
    // 0..100, so half way splits at 40, what is before the box goes with its first edge and what is past it with its last.
    let effects = EffectList::parse("wipe(0.5, 90deg, 0px)").unwrap();
    let d = EffectDraw { key: 3, layer: &layer, content_version: 1, transform: [1.0, 0.0, 0.0, 1.0, ox as f32, oy as f32], opacity: 1.0, scale: 1.0, time: 0.0, effects: &effects, inputs: blitz_ui::layer_effects::FrameInputs::default(), bounds: Some([20.0, 0.0, 60.0, 60.0]), clip: None };
    let mut encoder = device.create_command_encoder(&Default::default());
    let prepared = fx.prepare(&device, &queue, &mut encoder, (target.width(), target.height()), &[d]);
    {
        let tv = target.create_view(&Default::default());
        let mut pass = begin(&mut encoder, &tv);
        fx.draw(&mut pass, &prepared[0], (target.width(), target.height()));
    }
    queue.submit([encoder.finish()]);
    let img = read(&device, &queue, &target);
    for (x, want) in [(5u32, BG), (38, BG), (42, [200, 100, 50, 255]), (95, [200, 100, 50, 255])] {
        assert_eq!(px(&img, w, ox + x, oy + 30), want, "a wipe across the box at texture x {x}");
    }
}

#[test]
fn opacity_scales_the_result() {
    let (device, queue, _serial) = need_gpu!();
    let layer = solid_layer(&device, &queue, 40, 40, [255, 255, 255, 255]);
    let target = target_texture(&device, 80, 80);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let effects = EffectList::default();
    let draw = EffectDraw { key: 9, layer: &layer, content_version: 1, transform: [1.0, 0.0, 0.0, 1.0, 20.0, 20.0], opacity: 0.5, scale: 1.0, time: 0.0, effects: &effects, inputs: blitz_ui::layer_effects::FrameInputs::default(), bounds: None, clip: Some([0.0, 0.0, 40.0, 80.0]) };
    let mut encoder = device.create_command_encoder(&Default::default());
    let prepared = fx.prepare(&device, &queue, &mut encoder, (80, 80), &[draw]);
    {
        let tv = target.create_view(&Default::default());
        let mut pass = begin(&mut encoder, &tv);
        fx.draw(&mut pass, &prepared[0], (80, 80));
    }
    queue.submit([encoder.finish()]);
    let img = read(&device, &queue, &target);
    // Half white over the background, inside the clip; the background past it.
    let inside = px(&img, 80, 30, 40);
    for c in 0..3 {
        let want = (255.0 + f32::from(BG[c])) / 2.0;
        assert!((f32::from(inside[c]) - want).abs() <= 1.0, "half opacity: {inside:?}");
    }
    assert_eq!(px(&img, 80, 50, 40), BG, "clipped");
}

#[test]
fn reads_the_elements_own_effect() {
    let html = r#"<html><head><style>
        body { margin: 0; }
        #a { --layer-effect: glow(gold, 8px); }
        #c { --layer-effect: none; }
        #d { --layer-effect: sparkle(); }
    </style></head><body>
        <div id="a"><div id="b">inherits</div><div id="c">opts out</div></div>
        <div id="d">unknown</div><div id="e">nothing</div>
    </body></html>"#;
    let mut ui = UiDocument::new(html, "file:///tmp/", 320, 240, 1.0);
    ui.render();
    let doc = ui.document();
    let id = |s: &str| blitz_dom::NodeId::from_u64(ui.by_id(s).unwrap());
    assert_eq!(element_effect_text(doc, id("a")).as_deref(), Some("glow(gold, 8px)"));
    assert!(has_layer_effect(doc, id("a")));
    assert_eq!(element_effect_text(doc, id("b")), None, "an inherited value is the parent's effect, not the child's");
    assert_eq!(element_effect_text(doc, id("c")).as_deref(), Some("none"));
    assert!(!has_layer_effect(doc, id("c")));
    assert!(!has_layer_effect(doc, id("d")), "an unknown effect is dropped");
    assert_eq!(element_effect_text(doc, id("e")), None);
}

#[test]
fn candidates_are_found_under_display_contents() {
    let html = r#"<html><body style="margin:0">
        <div style="display: contents"><div style="display: contents">
            <div id="a" style="will-change: transform">a</div>
            <div id="b" style="isolation: isolate; --layer-effect: glow(gold, 8px)">b</div>
        </div></div>
        <div style="display: none"><div id="c" style="will-change: transform">c</div></div>
    </body></html>"#;
    let mut ui = UiDocument::new(html, "file:///tmp/", 320, 240, 1.0);
    ui.render();
    let id = |n: &str| blitz_dom::NodeId::from_u64(ui.by_id(n).unwrap());
    let doc = ui.document();
    let found = doc.compositor_layer_candidates(&|n| has_layer_effect(doc, n.id));
    assert!(!found.contains(&id("c")), "nothing under display: none is a layer");
    assert!(found.contains(&id("a")) && found.contains(&id("b")), "candidates under display: contents: {found:?}");
}

#[test]
fn a_label_beside_a_layer_is_not_over_it() {
    let html = r#"<html><body style="margin:0; font: 20px sans-serif">
        <div id="a" style="position:absolute; left:20px; top:20px; width:40px; height:40px; will-change: transform; background:red"></div>
        <div style="position:absolute; left:68px; top:28px">Label</div>
        <div id="b" style="position:absolute; left:20px; top:100px; width:80px; height:40px; will-change: transform; background:red"></div>
        <div style="position:absolute; left:68px; top:108px">Label</div>
    </body></html>"#;
    let mut ui = UiDocument::new(html, "file:///tmp/", 320, 240, 1.0);
    ui.render();
    let rect = |x: f64, y: f64, w: f64, h: f64| kurbo::Rect::new(x, y, x + w, y + h);
    let boxes = [(ui.by_id("a").unwrap(), rect(20.0, 20.0, 40.0, 40.0)), (ui.by_id("b").unwrap(), rect(20.0, 100.0, 80.0, 40.0))];
    let marks: Vec<_> = boxes.iter().map(|(n, r)| (blitz_dom::NodeId::from_u64(*n), kurbo::Rect::new(0.0, 0.0, r.width(), r.height()))).collect();
    let probe = blitz_ui::layers::probe_layers(ui.document_mut(), 1.0, 320, 240, &marks);
    let over = |i: usize| probe.overlaps(probe.hits.iter().find(|h| h.node == marks[i].0).unwrap(), boxes[i].1);
    assert!(over(1), "a label drawn on a layer is over it");
    assert!(!over(0), "a label beside a layer, 8px away, is not over it");
}

#[test]
fn the_tracker_keeps_each_elements_clock() {
    let html = r#"<html><body style="margin:0">
        <div id="a" style="--layer-effect: ripple(50% 50%, 6px, 48px, 400px, 1s)">a</div>
        <div id="b" style="--layer-effect: glow(gold, 8px, 1, 2s)">b</div>
        <div id="c">c</div>
    </body></html>"#;
    let mut ui = UiDocument::new(html, "file:///tmp/", 320, 240, 1.0);
    ui.render();
    let (a, b, c) = (ui.by_id("a").unwrap(), ui.by_id("b").unwrap(), ui.by_id("c").unwrap());
    let nodes = |ids: &[u64]| ids.iter().map(|&i| blitz_dom::NodeId::from_u64(i)).collect::<Vec<_>>();
    let mut tracker = EffectTracker::default();
    assert!(tracker.sync(ui.document(), nodes(&[a, b, c]), 10.0));
    assert!(tracker.get(nodes(&[c])[0]).is_none());
    assert_eq!(tracker.get(nodes(&[a])[0]).unwrap().started, 10.0);
    // Nothing changed: the clocks run on.
    assert!(!tracker.sync(ui.document(), nodes(&[a, b, c]), 10.5));
    assert_eq!(tracker.get(nodes(&[a])[0]).unwrap().elapsed(10.5), 0.5);
    assert!(tracker.animating(10.5));
    // The ripple is over after its second; the pulsing glow keeps animating.
    assert!(tracker.animating(12.0));
    // A new text restarts its element's clock only.
    ui.set_attribute(a, "style", "--layer-effect: ripple(10% 10%, 6px, 48px, 400px, 1s)");
    ui.render();
    assert!(tracker.sync(ui.document(), nodes(&[a, b, c]), 11.0));
    assert_eq!(tracker.get(nodes(&[a])[0]).unwrap().started, 11.0);
    assert_eq!(tracker.get(nodes(&[b])[0]).unwrap().started, 10.0);
    // An element no longer listed (no longer a layer) is forgotten; so is one whose effect is gone.
    ui.set_attribute(b, "style", "");
    ui.render();
    assert!(tracker.sync(ui.document(), nodes(&[b]), 12.0));
    assert!(tracker.is_empty());
}

/// A glow is the element's outer glow: where a dissolve or wipe takes the element away, the page shows, not the glow.
#[test]
fn a_glow_stays_outside_a_dissolved_element() {
    let (device, queue, _serial) = need_gpu!();
    let layer = solid_layer(&device, &queue, 100, 60, [200, 100, 50, 255]);
    let target = target_texture(&device, 200, 120);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let (ox, oy) = (50u32, 30u32);
    let effects = EffectList::parse("glow(rgb(255 0 0), 20px, 8) dissolve(0.5, 0)").unwrap();
    let img = effected(&device, &queue, &mut fx, &target, &layer, [1.0, 0.0, 0.0, 1.0, ox as f32, oy as f32], &effects, 0.0);
    let w = target.width();
    let mut page = 0;
    for y in oy + 2..oy + 58 {
        for x in ox + 2..ox + 98 {
            if px(&img, w, x, y) == BG {
                page += 1;
            }
        }
    }
    assert!(page > 600, "the page shows through a dissolved element: {page} pixels of it");
    // Outside the element the glow is still there.
    let near = px(&img, w, ox + 100 + 2, oy + 30);
    assert!(near[0] > 150, "the glow outside: {near:?}");
}

/// A layer's bind groups are made once per uniform buffer of the pass's ring and kept while its texture stays, and each
/// frame still draws that frame's parameters.
#[test]
fn bind_groups_are_kept_across_frames() {
    let (device, queue, _serial) = need_gpu!();
    let layer = solid_layer(&device, &queue, 100, 60, [200, 100, 50, 255]);
    let target = target_texture(&device, 200, 120);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let (ox, oy) = (50u32, 30u32);
    let w = target.width();
    // Ten frames of a wipe moving across: each frame's split where that frame's progress puts it.
    for frame in 0..10u32 {
        let progress = frame as f32 / 10.0;
        let effects = EffectList::parse(&format!("wipe({progress}, 90deg, 0px)")).unwrap();
        let img = effected(&device, &queue, &mut fx, &target, &layer, [1.0, 0.0, 0.0, 1.0, ox as f32, oy as f32], &effects, 0.0);
        let split = (progress * 100.0).round() as u32;
        if split >= 2 {
            assert_eq!(px(&img, w, ox + split - 2, oy + 30), BG, "frame {frame}: gone before {split}");
        }
        assert_eq!(px(&img, w, ox + split + 1, oy + 30), [200, 100, 50, 255], "frame {frame}: whole past {split}");
    }
    assert_eq!(fx.groups_made, 3, "one bind group for each of the ring's three buffers");
    // A new texture (the layer repainted) makes them again.
    let repainted = solid_layer(&device, &queue, 100, 60, [200, 100, 50, 255]);
    for _ in 0..3 {
        let _ = effected(&device, &queue, &mut fx, &target, &repainted, [1.0, 0.0, 0.0, 1.0, ox as f32, oy as f32], &EffectList::default(), 0.0);
    }
    assert_eq!(fx.groups_made, 6);
}

// ---- the second round: feedback, material and themed motifs -------------------------------------------------------

/// The layer through the effect pass with these inputs, its border box `bounds` (None: the texture).
#[allow(clippy::too_many_arguments)]
fn effected_with(device: &wgpu::Device, queue: &wgpu::Queue, fx: &mut LayerEffects, target: &wgpu::Texture, layer: &wgpu::Texture, at: (f32, f32), effects: &EffectList, time: f32, inputs: FrameInputs, bounds: Option<[f32; 4]>) -> Vec<u8> {
    let size = (target.width(), target.height());
    let draw = EffectDraw { key: 7, layer, content_version: 1, transform: [1.0, 0.0, 0.0, 1.0, at.0, at.1], opacity: 1.0, scale: 1.0, time, effects, inputs, bounds, clip: None };
    let mut encoder = device.create_command_encoder(&Default::default());
    let prepared = fx.prepare(device, queue, &mut encoder, size, &[draw]);
    {
        let tv = target.create_view(&Default::default());
        let mut pass = begin(&mut encoder, &tv);
        fx.draw(&mut pass, &prepared[0], size);
    }
    queue.submit([encoder.finish()]);
    read(device, queue, target)
}

/// A layer of `w` x `h` whose texel (x, y) is `paint(x, y)`.
fn painted_layer(device: &wgpu::Device, queue: &wgpu::Queue, w: u32, h: u32, paint: impl Fn(u32, u32) -> [u8; 4]) -> wgpu::Texture {
    let layer = layer_texture(device, w, h);
    let data: Vec<u8> = (0..h).flat_map(|y| (0..w).map(move |x| (x, y))).flat_map(|(x, y)| paint(x, y)).collect();
    write(queue, &layer, &data);
    layer
}

/// A 200x120 panel (opaque, two-tone so a motif over it shows) inside a 10 px transparent margin.
fn panel_layer(device: &wgpu::Device, queue: &wgpu::Queue) -> wgpu::Texture {
    painted_layer(device, queue, 220, 140, |x, y| {
        if (10..210).contains(&x) && (10..130).contains(&y) {
            if (x / 20 + y / 20) % 2 == 0 { [90, 70, 50, 255] } else { [70, 90, 110, 255] }
        } else {
            [0, 0, 0, 0]
        }
    })
}

fn inputs() -> FrameInputs {
    FrameInputs::default()
}

#[test]
fn second_round_zero_strength_is_neutral() {
    let (device, queue, _serial) = need_gpu!();
    let layer = card_layer(&device, &queue);
    let target = target_texture(&device, 320, 240);
    let reference = LayerComposite::new(&device);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let w = target.width();
    let want = reference.composite(&device, &queue, &target, &layer, [1.0, 0.0, 0.0, 1.0, 40.0, 30.0], [0.0, 0.0, 320.0, 240.0], 1.0);
    let settled = FrameInputs { fill: Some((0.6, 0.6)), ..inputs() };
    let hit = FrameInputs { hits: [None, None, None, Some((Position::Percent(40.0), Position::Percent(50.0), 0.1))], ready_age: Some(0.2), flash: 1.0, ..inputs() };
    let cases: [(&str, FrameInputs); 10] = [
        ("liquid(transparent, 0px, transparent)", settled),
        ("liquid(transparent, 4px, transparent)", FrameInputs { fill: Some((0.6, 0.6)), slosh: Some((1.0, 5.0)), ..inputs() }),
        ("shockwave(0px)", hit),
        ("rune(transparent, 2px, 1s, 3px)", hit),
        ("rune(gold, 2px, 1s, 3px)", inputs()),
        ("relief(0)", inputs()),
        ("foil(3, 0)", inputs()),
        ("theme(ember, 14px, orange, black, 0)", hit),
        ("theme(steel)", FrameInputs { intensity: 0.0, ..hit }),
        ("liquid(transparent, 0px, transparent) shockwave(0px) rune(transparent) relief(0) foil(1, 0) theme(water, 10px, white, white, 0)", FrameInputs { fill: Some((0.3, 0.3)), ..hit }),
    ];
    for (text, i) in cases {
        let effects = EffectList::parse(text).unwrap();
        let got = effected_with(&device, &queue, &mut fx, &target, &layer, (40.0, 30.0), &effects, 0.5, i, None);
        let (d, x, y) = max_diff(&got, &want, w);
        assert!(d <= 1, "{text}: off by {d} at ({x}, {y}): {:?} against {:?}", px(&got, w, x, y), px(&want, w, x, y));
    }
}

#[test]
fn a_liquid_bar_eases_both_ways_and_leaves_a_drain_trail() {
    let (device, queue, _serial) = need_gpu!();
    // A 200x20 bar: its plain fill (red) to 60%, its track (dark) past it.
    let (fill, track) = ([200, 40, 40, 255], [30, 30, 40, 255]);
    let layer = painted_layer(&device, &queue, 200, 20, |x, _| if x < 120 { fill } else { track });
    let target = target_texture(&device, 240, 60);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let w = target.width();
    let (ox, oy) = (20u32, 20u32);
    let effects = EffectList::parse("liquid(transparent, 0px, rgb(255 255 255), 2s)").unwrap();
    // Draining: the level eased to 0.8 of the way, the target 0.6: the fill reaches 160 px, the track beyond.
    let draining = FrameInputs { fill: Some((0.8, 0.6)), drain: Some((0.9, 0.0)), ..inputs() };
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, draining, None);
    assert_eq!(px(&img, w, ox + 140, oy + 10), fill, "the fill continues to the eased level");
    assert_eq!(px(&img, w, ox + 150, oy + 10), fill);
    // The drain trail from the level to where it was (0.9: 180 px), full strength in its first half.
    assert_eq!(px(&img, w, ox + 170, oy + 10), [255, 255, 255, 255], "the drain trail");
    assert_eq!(px(&img, w, ox + 190, oy + 10), track, "past the trail, the track");
    // Filling: the level eased to 0.4, the target 0.6: the track shows from 80 px.
    let filling = FrameInputs { fill: Some((0.4, 0.6)), ..inputs() };
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, filling, None);
    assert_eq!(px(&img, w, ox + 60, oy + 10), fill);
    assert_eq!(px(&img, w, ox + 100, oy + 10), track, "the fill not yet risen");
    // Settled: the plain bar.
    let settled = FrameInputs { fill: Some((0.6, 0.6)), ..inputs() };
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, settled, None);
    assert_eq!(px(&img, w, ox + 100, oy + 10), fill);
    assert_eq!(px(&img, w, ox + 140, oy + 10), track);
}

#[test]
fn a_shockwave_moves_a_known_point() {
    let (device, queue, _serial) = need_gpu!();
    let (lw, lh) = (240u32, 160u32);
    let layer = coordinate_layer(&device, &queue, lw, lh);
    let target = target_texture(&device, 300, 220);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let effects = EffectList::parse("shockwave(10px, 40px, 200px, 2s)").unwrap();
    let i = FrameInputs { hits: [None, None, None, Some((Position::Px(60.0), Position::Px(80.0), 0.25))], ..inputs() };
    let s = effects.state_with(0.0, 1.0, [0.0, 0.0, lw as f32, lh as f32], &i);
    assert_eq!(s.hits[3], [60.0, 80.0, 7.65625, 50.0]);
    let (ox, oy) = (20u32, 30u32);
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, i, None);
    let w = target.width();
    let p = (100.5, 80.5);
    let q = ripple_read(p, (60.0, 80.0), s.hits[3][2], 40.0, s.hits[3][3], s.shock[1], (lw as f32, lh as f32));
    let got = px(&img, w, ox + 100, oy + 80);
    assert!((f32::from(got[0]) - (q.0 - 0.5)).abs() <= 1.0, "read {} want {:.2}", got[0], q.0 - 0.5);
    assert!(q.0 - p.0 < -6.0);
    // Reduced motion stills it.
    let still = FrameInputs { reduced_motion: true, ..i };
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, still, None);
    assert_eq!(px(&img, w, ox + 100, oy + 80)[0], 100);
}

/// The contour lit by a still continuous rune trace (its ring) shows where the distance field puts the silhouette:
/// `inset` px inside the panel's edge, nowhere else.
#[test]
fn the_distance_field_follows_the_silhouette() {
    let (device, queue, _serial) = need_gpu!();
    let layer = panel_layer(&device, &queue);
    let target = target_texture(&device, 260, 180);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let w = target.width();
    let (ox, oy) = (20u32, 20u32);
    let effects = EffectList::parse("rune(rgb(255 0 0), 2px, 1s, 6px, loop 2s)").unwrap();
    let still = FrameInputs { reduced_motion: true, ..inputs() };
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, still, None);
    // The panel's left edge is at texture x 10, so the line (inset 6, 2 wide) centres on x 17; mid-height, y 70.
    let red = |c: [u8; 4]| c[0] > 120 && c[1] < 80;
    let on = px(&img, w, ox + 17, oy + 70);
    assert!(red(on), "the ring at 7 px in: {on:?}");
    for x in [11u32, 13, 22, 30, 110] {
        let c = px(&img, w, ox + x, oy + 70);
        assert!(!red(c), "nothing at x {x}: {c:?}");
    }
    // The top edge too (y 10 + 7).
    assert!(red(px(&img, w, ox + 110, oy + 17)));
    assert_eq!(fx.fields_built, 1);
    // The field is kept while the texture is.
    let _ = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.5, still, None);
    assert_eq!(fx.fields_built, 1);
}

/// A rune that fades in place lights its whole contour alike, from the first frame.
#[test]
fn a_fading_rune_is_even_round_its_contour() {
    let (device, queue, _serial) = need_gpu!();
    let layer = panel_layer(&device, &queue);
    let target = target_texture(&device, 260, 180);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let w = target.width();
    let effects = EffectList::parse("rune(rgb(255 0 0), 2px, 1s, 6px, fade)").unwrap();
    let mut at = |age: f32| {
        let ready = FrameInputs { ready_age: Some(age), ..inputs() };
        let img = effected_with(&device, &queue, &mut fx, &target, &layer, (20.0, 20.0), &effects, 0.0, ready, None);
        // The top edge near its start and near its end, and the left edge.
        [px(&img, w, 20 + 60, 20 + 17)[0], px(&img, w, 20 + 160, 20 + 17)[0], px(&img, w, 20 + 17, 20 + 70)[0]]
    };
    let first = at(0.0);
    assert!(first.iter().all(|c| *c > 240), "lit whole: {first:?}");
    let half = at(0.5);
    assert!(half.iter().all(|c| c.abs_diff(half[0]) < 12 && *c < 200), "fading alike: {half:?}");
}

#[test]
fn relief_lights_edges_and_leaves_flats() {
    let (device, queue, _serial) = need_gpu!();
    // Dark on the left, bright on the right: one vertical edge at x 60.
    let layer = painted_layer(&device, &queue, 120, 60, |x, _| if x < 60 { [60, 60, 60, 255] } else { [200, 200, 200, 255] });
    let target = target_texture(&device, 160, 100);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let w = target.width();
    let (ox, oy) = (20u32, 20u32);
    // The step rises to the right, so its slope faces left. Lit from the left it brightens; flats stay as they are.
    let effects = EffectList::parse("relief(4, 270deg, white, 0)").unwrap();
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, inputs(), None);
    for x in [10u32, 40, 80, 110] {
        assert_eq!(px(&img, w, ox + x, oy + 30), if x < 60 { [60, 60, 60, 255] } else { [200, 200, 200, 255] }, "flat at x {x}");
    }
    let lit = px(&img, w, ox + 60, oy + 30);
    assert!(lit[0] > 205, "the slope brightens facing the light: {lit:?}");
    // Lit from the right, it darkens.
    let effects = EffectList::parse("relief(4, 90deg, white, 0)").unwrap();
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, inputs(), None);
    let away = px(&img, w, ox + 60, oy + 30);
    assert!(away[0] < 190, "the slope darkens facing away: {away:?}");
    // Led by the pointer: to its left, as lit from the left.
    let effects = EffectList::parse("relief(4, pointer, white, 0)").unwrap();
    let left = FrameInputs { pointer: Some([0.0, 30.0]), presence: 1.0, ..inputs() };
    let right = FrameInputs { pointer: Some([119.0, 30.0]), presence: 1.0, ..inputs() };
    let a = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, left, None);
    let b = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 0.0, right, None);
    assert!(px(&a, w, ox + 60, oy + 30)[0] > px(&b, w, ox + 60, oy + 30)[0], "the pointer leads the light");
}

#[test]
fn a_relief_band_lights_the_edge_and_leaves_the_inside() {
    // A panel whose inside has edges of its own (a checker, as text and icons have): a relief lights them all; with a
    // band it lights the silhouette's band alone (the distance field, as a theme's motif) and leaves the inside as it is.
    let (device, queue, _serial) = need_gpu!();
    let layer = panel_layer(&device, &queue);
    let target = target_texture(&device, 260, 180);
    let reference = LayerComposite::new(&device);
    let w = target.width();
    let (ox, oy) = (20.0f32, 20.0f32);
    let plain = reference.composite(&device, &queue, &target, &layer, [1.0, 0.0, 0.0, 1.0, ox, oy], [0.0, 0.0, 260.0, 180.0], 1.0);
    let (x0, y0, x1, y1) = (30u32, 30u32, 230u32, 150u32);
    let deep = |x: u32, y: u32| x >= x0 + 15 && x < x1 - 15 && y >= y0 + 15 && y < y1 - 15;
    let mut fx = LayerEffects::new(&device, FORMAT);
    let whole = EffectList::parse("relief(4, 315deg, white, 0.5)").unwrap();
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox, oy), &whole, 0.0, inputs(), None);
    let inside_lit = (x0 + 15..x1 - 15).flat_map(|x| (y0 + 15..y1 - 15).map(move |y| (x, y))).filter(|&(x, y)| px(&img, w, x, y) != px(&plain, w, x, y)).count();
    assert!(inside_lit > 200, "without a band the inside's edges are lit: {inside_lit}");
    let band = EffectList::parse("relief(4, 315deg, white, 0.5, 12px)").unwrap();
    assert_eq!(band.relief.unwrap().band, 12.0);
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox, oy), &band, 0.0, inputs(), None);
    let (d, x, y) = max_diff_where(&img, &plain, w, deep);
    assert!(d <= 1, "the band leaves the inside alone: {d} at ({x}, {y})");
    let edge_lit = (x0..x0 + 6).flat_map(|x| (y0 + 20..y1 - 20).map(move |y| (x, y))).filter(|&(x, y)| px(&img, w, x, y) != px(&plain, w, x, y)).count();
    assert!(edge_lit > 40, "the band is lit: {edge_lit}");
}

#[test]
fn foil_touches_only_the_bright_parts() {
    let (device, queue, _serial) = need_gpu!();
    let layer = painted_layer(&device, &queue, 120, 60, |x, _| if x < 60 { [70, 60, 50, 255] } else { [240, 235, 220, 255] });
    let target = target_texture(&device, 160, 100);
    let mut fx = LayerEffects::new(&device, FORMAT);
    let w = target.width();
    let (ox, oy) = (20u32, 20u32);
    let effects = EffectList::parse("foil(4, 1)").unwrap();
    let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox as f32, oy as f32), &effects, 1.0, inputs(), None);
    for x in (0..58).step_by(7) {
        for y in (0..60).step_by(9) {
            assert_eq!(px(&img, w, ox + x, oy + y), [70, 60, 50, 255], "the dark part untouched at {x}, {y}");
        }
    }
    let changed = (62..120).filter(|&x| px(&img, w, ox + x, oy + 30) != [240, 235, 220, 255]).count();
    assert!(changed > 40, "the bright part takes the foil: {changed} of 58");
}

#[test]
fn every_motif_stays_in_its_band() {
    let (device, queue, _serial) = need_gpu!();
    let layer = panel_layer(&device, &queue);
    let target = target_texture(&device, 260, 180);
    let reference = LayerComposite::new(&device);
    let w = target.width();
    let (ox, oy) = (20.0f32, 20.0f32);
    let plain = reference.composite(&device, &queue, &target, &layer, [1.0, 0.0, 0.0, 1.0, ox, oy], [0.0, 0.0, 260.0, 180.0], 1.0);
    // The panel in target pixels, and its band (16 px) and a 3 px margin for the field's half resolution.
    let (x0, y0, x1, y1) = (30u32, 30u32, 230u32, 150u32);
    let deep = |x: u32, y: u32| x >= x0 + 19 && x < x1 - 19 && y >= y0 + 19 && y < y1 - 19;
    let outside = |x: u32, y: u32| x < x0 || x >= x1 || y < y0 || y >= y1;
    // Every motif, procedural and from materials (noisy tiles, so each reads something).
    const TILES: u32 = blitz_ui::layer_effects::materials::TILES;
    let side = 64u32;
    let texels = (0..side * side * TILES).flat_map(|i| (0..4u32).map(move |c| (((i / 5 + c * 7) ^ (i / (side * 6))).wrapping_mul(97) % 255 + 1) as u8)).collect::<Vec<_>>();
    let tiles = Materials::from_column(side, side * TILES, texels).unwrap();
    let names = ["steel", "ember", "lantern", "smoke", "water", "iron", "glass", "leaf", "moss", "wind", "song", "aurora", "amber", "rift", "ley"];
    for (motif, materials) in names.iter().flat_map(|m| [(*m, None), (*m, Some(tiles.clone()))]) {
        let mut fx = LayerEffects::new_quick(&device, FORMAT);
        fx.add_full(LayerEffects::full_parts_with(&device, FORMAT, materials));
        let effects = EffectList::parse(&format!("theme({motif}, 16px)")).unwrap();
        let roused = FrameInputs { level: 1.0, flash: 1.0, ..inputs() };
        let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox, oy), &effects, 2.3, roused, None);
        let (d, x, y) = max_diff_where(&img, &plain, w, |x, y| deep(x, y) || outside(x, y));
        assert!(d <= 1, "{motif}: changed past its band at ({x}, {y}) by {d}");
        let band_changed = (x0..x0 + 12).flat_map(|x| (y0 + 20..y1 - 20).map(move |y| (x, y))).filter(|&(x, y)| px(&img, w, x, y) != px(&plain, w, x, y)).count();
        assert!(band_changed > 100, "{motif}: draws in its band ({band_changed} pixels changed)");
        // Moving, two times differ; reduced motion, they are the same still frame.
        let later = effected_with(&device, &queue, &mut fx, &target, &layer, (ox, oy), &effects, 3.1, roused, None);
        assert!(max_diff(&img, &later, w).0 > 1, "{motif}: animates");
        let still = FrameInputs { reduced_motion: true, ..roused };
        let a = effected_with(&device, &queue, &mut fx, &target, &layer, (ox, oy), &effects, 2.3, still, None);
        let b = effected_with(&device, &queue, &mut fx, &target, &layer, (ox, oy), &effects, 9.7, still, None);
        assert_eq!(max_diff(&a, &b, w).0, 0, "{motif}: held still under reduced motion");
        // The root's intensity at 0: the plain panel.
        let off = FrameInputs { intensity: 0.0, ..roused };
        let img = effected_with(&device, &queue, &mut fx, &target, &layer, (ox, oy), &effects, 2.3, off, None);
        assert!(max_diff(&img, &plain, w).0 <= 1, "{motif}: intensity 0 is plain");
    }
}

#[test]
fn the_quick_pass_draws_the_first_round_as_the_whole_one_does() {
    // The quick shader is the whole one without the second round: what it draws of the first round is the same, to the
    // bit; a layer with a second-round family waits for the parts, which may be built apart (another thread) and added.
    let quick = blitz_ui::layer_effects::quick_shader();
    assert!(quick.contains("fn fs(") && quick.contains("fn ripple_source(") && quick.contains("fn dissolve_field("));
    assert!(!quick.contains("fn shock_source(") && !quick.contains("fn motif(") && !quick.contains("fn relief(") && !quick.lines().any(|l| l.trim_start().starts_with("// [full]")));
    let (device, queue, _serial) = need_gpu!();
    let layer = panel_layer(&device, &queue);
    let target = target_texture(&device, 260, 180);
    let w = target.width();
    let mut whole = LayerEffects::new(&device, FORMAT);
    let mut fx = LayerEffects::new_quick(&device, FORMAT);
    assert!(!fx.has_full() && whole.has_full());
    for text in ["ripple(40% 50%, 8px, 48px, 240px, 2s infinite)", "glow(rgb(255 200 80), 12px, 1.2)", "dissolve(0.4, 0.08, orange, 10px)", "wipe(0.4, 60deg, 20px)"] {
        let effects = EffectList::parse(text).unwrap();
        assert!(!effects.needs_full());
        let a = effected_with(&device, &queue, &mut fx, &target, &layer, (20.0, 20.0), &effects, 0.7, inputs(), None);
        let b = effected_with(&device, &queue, &mut whole, &target, &layer, (20.0, 20.0), &effects, 0.7, inputs(), None);
        let (d, x, y) = max_diff(&a, &b, w);
        assert_eq!(d, 0, "{text}: the quick pass differs at ({x}, {y})");
    }
    let theme = EffectList::parse("theme(steel, 16px) rune(gold, 2px, 1s, 4px, loop 2s)").unwrap();
    assert!(theme.needs_full());
    fx.add_full(LayerEffects::full_parts(&device, FORMAT));
    assert!(fx.has_full());
    let roused = FrameInputs { level: 1.0, ..inputs() };
    let a = effected_with(&device, &queue, &mut fx, &target, &layer, (20.0, 20.0), &theme, 1.3, roused, None);
    let b = effected_with(&device, &queue, &mut whole, &target, &layer, (20.0, 20.0), &theme, 1.3, roused, None);
    assert_eq!(max_diff(&a, &b, w).0, 0, "the parts added draw as the whole pass");
    // Parts for another format are dropped.
    let mut other = LayerEffects::new_quick(&device, FORMAT);
    other.add_full(LayerEffects::full_parts(&device, wgpu::TextureFormat::Bgra8Unorm));
    assert!(!other.has_full());
}

#[test]
fn hit_testing_never_reads_an_effect() {
    // Effects live in the compositor alone: an element's box, and so elementFromPoint and its hits, are the
    // document's. A panel under every second-round effect hit-tests as without them.
    let html = r#"<html><body style="margin:0">
        <div id="a" style="position:absolute;left:20px;top:20px;width:100px;height:60px;isolation:isolate;--layer-effect:theme(ember) rune(gold, 2px, 1s, 3px, loop 1s) relief(2) foil(3) liquid() shockwave()">a</div>
        <div id="b" style="position:absolute;left:20px;top:20px;width:100px;height:60px;isolation:isolate;display:none">b</div>
    </body></html>"#;
    let mut ui = UiDocument::new(html, "file:///tmp/", 320, 240, 1.0);
    ui.render();
    let a = ui.by_id("a").unwrap();
    assert!(has_layer_effect(ui.document(), blitz_dom::NodeId::from_u64(a)));
    for (x, y, want) in [(30.0, 30.0, Some(a)), (119.0, 79.0, Some(a)), (125.0, 50.0, None), (21.0, 85.0, None)] {
        let got = ui.element_at(x, y).filter(|&n| n == a);
        assert_eq!(got, want, "hit at ({x}, {y})");
    }
}
