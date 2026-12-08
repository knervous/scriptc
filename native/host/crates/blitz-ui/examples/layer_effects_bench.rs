//! The layer effect pass's cost (blitz-ui layer_effects): N layers composited into a 1920x1080 target, plain (the
//! window's viewport blit) against each effect, on this machine's GPU. Per frame: the CPU time to prepare, encode and
//! submit the composite, and the GPU time between timestamps at its start and end (the target's clear included in
//! both; the glow mask's compute passes included when a frame rebuilds them). Each frame is waited for, so the GPU time
//! is the frame's own, not throughput. An effect's frames alternate with plain frames of the same layers, and each row
//! compares the two medians from the same window (the GPU's clocks move with its load).
//!
//!   cargo run --release --offline -p blitz-ui --features gpu-vello --example layer_effects_bench -- [frames] [layer WxH]
//!       [effect,effect,...]
//!
//! The third argument picks effects by name (default all). The second round's inputs are fed as a page would: a liquid
//! bar's fill with a slosh and a drain trail, a hit every 0.7 s for the shockwave, the pointer over relief and foil, a
//! theme's level at one half.
//! WGPU_BACKEND picks the backend (dx12, vulkan) as the host's does. Prints one line per (effect, layers): CPU and GPU
//! medians and p95s in ms, the interleaved plain frames' medians, and the GPU time over plain (in all, and per layer).
use std::time::Instant;

use blitz_ui::UiDocument;
use blitz_ui::gpu_paint::{GpuUiPainter, TARGET_FORMAT, element_scene};
use blitz_ui::layer_effects::{EffectDraw, EffectList, FrameInputs, LayerEffects, Position};
use vello::wgpu;

const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Bgra8Unorm;
const SIZE: (u32, u32) = (1920, 1080);

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let frames: usize = args.first().and_then(|a| a.parse().ok()).unwrap_or(300);
    let (lw, lh) = args.get(1).and_then(|a| a.split_once('x')).and_then(|(w, h)| Some((w.parse().ok()?, h.parse().ok()?))).unwrap_or((360u32, 240u32));

    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle_from_env());
    let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions { power_preference: wgpu::PowerPreference::HighPerformance, ..Default::default() })).expect("adapter");
    let wanted = wgpu::Features::TIMESTAMP_QUERY | wgpu::Features::TIMESTAMP_QUERY_INSIDE_ENCODERS;
    let features = adapter.features() & wanted;
    let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor { required_features: features, ..Default::default() })).expect("device");
    let timed = features.contains(wanted);
    let info = adapter.get_info();
    println!("adapter {} ({:?}), timestamps {}, target {}x{} {:?}, layers {lw}x{lh}, {frames} frames", info.name, info.backend, if timed { "yes" } else { "no (CPU only)" }, SIZE.0, SIZE.1, FORMAT);

    let layers: Vec<wgpu::Texture> = (0..8).map(|i| card_layer(&device, &queue, lw, lh, i)).collect();
    let target = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("bench target"),
        size: wgpu::Extent3d { width: SIZE.0, height: SIZE.1, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: FORMAT,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        view_formats: &[],
    });
    let target_view = target.create_view(&Default::default());
    let queries = timed.then(|| {
        let set = device.create_query_set(&wgpu::QuerySetDescriptor { label: None, ty: wgpu::QueryType::Timestamp, count: 2 });
        let resolve = device.create_buffer(&wgpu::BufferDescriptor { label: None, size: 16, usage: wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC, mapped_at_creation: false });
        let read = device.create_buffer(&wgpu::BufferDescriptor { label: None, size: 16, usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ, mapped_at_creation: false });
        (set, resolve, read)
    });
    let period = f64::from(queue.get_timestamp_period());
    let mut bench = Bench { plain: Plain::new(&device), fx: LayerEffects::new(&device, FORMAT), device, queue, layers, target_view, queries, period, layer_size: (lw, lh) };

    // (name, effect text, whether the layer is repainted every frame (its glow mask and distance field rebuilt), the
    // inputs at a time in seconds)
    let still: fn(f32) -> FrameInputs = |_| FrameInputs::default();
    let liquid: fn(f32) -> FrameInputs = |t| {
        let age = t % 1.2;
        FrameInputs { fill: Some((0.55, 0.5)), drain: Some((0.8, age)), slosh: Some((0.6, age)), ..FrameInputs::default() }
    };
    let hit: fn(f32) -> FrameInputs = |t| {
        let mut i = FrameInputs::default();
        i.hits[0] = Some((Position::Percent(40.0), Position::Percent(50.0), t % 0.7));
        i
    };
    let pointer: fn(f32) -> FrameInputs = |t| FrameInputs { pointer: Some([180.0 + 120.0 * t.sin(), 120.0]), presence: 1.0, ..FrameInputs::default() };
    let roused: fn(f32) -> FrameInputs = |_| FrameInputs { level: 0.5, ..FrameInputs::default() };
    let all: Vec<(&str, &str, bool, fn(f32) -> FrameInputs)> = vec![
        ("none", "none", false, still),
        ("ripple", "ripple(40% 50%, 8px, 48px, 240px, 2s infinite)", false, still),
        ("glow", "glow(rgb(255 200 80), 16px, 1.2)", false, still),
        ("glow-pulse", "glow(rgb(255 200 80), 16px, 1.2, 1.5s)", false, still),
        ("glow-repaint", "glow(rgb(255 200 80), 16px, 1.2)", true, still),
        ("glow-32px", "glow(rgb(255 200 80), 32px, 1.2)", false, still),
        ("dissolve", "dissolve(0.45, 0.08, orange, 14px)", false, still),
        ("wipe", "wipe(0.45, 60deg, 24px)", false, still),
        ("all", "ripple(40% 50%, 8px, 48px, 240px, 2s infinite) glow(rgb(255 200 80), 16px, 1.2, 1.5s) dissolve(0.3, 0.08, orange)", false, still),
        ("liquid", "liquid(rgb(255 255 255 / 0.7), 3px, rgb(255 255 255 / 0.5), 1.2s)", false, liquid),
        ("shockwave", "shockwave(6px, 30px, 320px, 700ms)", false, hit),
        ("rune", "rune(rgb(255 210 120), 2px, 1s, 4px, loop 2s)", false, still),
        ("relief", "relief(1.5, pointer, white, 0.4)", false, pointer),
        ("foil", "foil(4, 1)", false, pointer),
        ("steel", "theme(steel, 16px)", false, roused),
        ("ember", "theme(ember, 16px)", false, roused),
        ("lantern", "theme(lantern, 16px)", false, roused),
        ("smoke", "theme(smoke, 16px)", false, roused),
        ("water", "theme(water, 16px)", false, roused),
        ("theme-repaint", "theme(steel, 16px)", true, roused),
    ];
    let picked: Option<Vec<String>> = args.get(2).map(|a| a.split(',').map(str::to_string).collect());
    let variants: Vec<_> = all.into_iter().filter(|(name, ..)| picked.as_ref().is_none_or(|p| p.iter().any(|q| q == name))).collect();
    // The GPU's clocks move with its load (a DX12 run halved its times part way through), so each effect's frames
    // alternate with plain frames of the same layers, and each row compares the two within its own window.
    println!(
        "{:<13} {:>6} | {:>8} {:>8} {:>8} | {:>8} {:>8} {:>8} | {:>9} {:>8}",
        "effect", "layers", "cpu p50", "cpu p95", "plain", "gpu p50", "gpu p95", "plain", "gpu over", "/layer"
    );
    for (name, text, repaint, feed) in variants {
        let effects = EffectList::parse(text).expect("effect");
        for n in [1usize, 4, 8] {
            let (mut cpu, mut gpu, mut plain_cpu, mut plain_gpu) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
            for frame in 0..2 * (frames + 30) {
                let warm = frame >= 60;
                if frame % 2 == 0 {
                    let (c, g) = bench.frame(None, n, frame, false, FrameInputs::default());
                    if warm {
                        plain_cpu.push(c);
                        plain_gpu.push(g);
                    }
                } else {
                    let (c, g) = bench.frame(Some(&effects), n, frame, repaint, feed(frame as f32 / 120.0));
                    if warm {
                        cpu.push(c);
                        gpu.push(g);
                    }
                }
            }
            let (c50, c95) = stats(&mut cpu);
            let (g50, g95) = stats(&mut gpu);
            let (pc50, _) = stats(&mut plain_cpu);
            let (pg50, _) = stats(&mut plain_gpu);
            let over = g50 - pg50;
            println!("{name:<13} {n:>6} | {c50:>8.3} {c95:>8.3} {pc50:>8.3} | {g50:>8.3} {g95:>8.3} {pg50:>8.3} | {over:>9.4} {:>8.4}", over / n as f64);
        }
    }
}

struct Bench {
    device: wgpu::Device,
    queue: wgpu::Queue,
    layers: Vec<wgpu::Texture>,
    target_view: wgpu::TextureView,
    plain: Plain,
    fx: LayerEffects,
    queries: Option<(wgpu::QuerySet, wgpu::Buffer, wgpu::Buffer)>,
    period: f64,
    layer_size: (u32, u32),
}

impl Bench {
    /// One composite of `n` layers, plain (`effects` None) or through the effect pass, waited for: its CPU time (prepare,
    /// encode, submit) and GPU time (timestamps at the encoder's start and end; NaN without them), in ms.
    fn frame(&mut self, effects: Option<&EffectList>, n: usize, frame: usize, repaint: bool, inputs: FrameInputs) -> (f64, f64) {
        let (lw, lh) = self.layer_size;
        let time = frame as f32 / 120.0;
        let started = Instant::now();
        let mut encoder = self.device.create_command_encoder(&Default::default());
        if let Some((set, ..)) = &self.queries {
            encoder.write_timestamp(set, 0);
        }
        let places: Vec<[f32; 6]> = (0..n).map(|i| place(i, lw, lh)).collect();
        let prepared = effects.map(|effects| {
            let draws: Vec<EffectDraw> = (0..n)
                .map(|i| EffectDraw {
                    key: i as u64,
                    layer: &self.layers[i],
                    content_version: if repaint { frame as u64 } else { 0 },
                    transform: places[i],
                    opacity: 1.0,
                    scale: 1.0,
                    time,
                    effects,
                    inputs,
                    bounds: None,
                    clip: None,
                })
                .collect();
            self.fx.prepare(&self.device, &self.queue, &mut encoder, SIZE, &draws)
        });
        let groups: Vec<wgpu::BindGroup> = if prepared.is_none() { (0..n).map(|i| self.plain.group(&self.device, &self.layers[i])).collect() } else { Vec::new() };
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("bench composite"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &self.target_view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color { r: 0.1, g: 0.15, b: 0.2, a: 1.0 }), store: wgpu::StoreOp::Store },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            match &prepared {
                Some(prepared) => {
                    for p in prepared {
                        self.fx.draw(&mut pass, p, SIZE);
                    }
                }
                None => {
                    for (i, g) in groups.iter().enumerate() {
                        let t = places[i];
                        pass.set_viewport(t[4], t[5], lw as f32, lh as f32, 0.0, 1.0);
                        pass.set_pipeline(&self.plain.pipeline);
                        pass.set_bind_group(0, g, &[]);
                        pass.draw(0..3, 0..1);
                    }
                    pass.set_viewport(0.0, 0.0, SIZE.0 as f32, SIZE.1 as f32, 0.0, 1.0);
                }
            }
        }
        if let Some((set, resolve, read)) = &self.queries {
            encoder.write_timestamp(set, 1);
            encoder.resolve_query_set(set, 0..2, resolve, 0);
            encoder.copy_buffer_to_buffer(resolve, 0, read, 0, 16);
        }
        self.queue.submit([encoder.finish()]);
        let cpu_ms = started.elapsed().as_secs_f64() * 1e3;
        let gpu_ms = match &self.queries {
            Some((_, _, read)) => {
                read.slice(..).map_async(wgpu::MapMode::Read, |_| {});
                self.device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
                let ms = {
                    let data = read.slice(..).get_mapped_range().expect("mapped");
                    let a = u64::from_le_bytes(data[0..8].try_into().unwrap());
                    let b = u64::from_le_bytes(data[8..16].try_into().unwrap());
                    b.saturating_sub(a) as f64 * self.period / 1e6
                };
                read.unmap();
                ms
            }
            None => {
                self.device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
                f64::NAN
            }
        };
        (cpu_ms, gpu_ms)
    }
}

/// Where layer `i` of 8 sits: a 4 x 2 grid over the target, spaced out, on whole pixels.
fn place(i: usize, lw: u32, lh: u32) -> [f32; 6] {
    let (col, row) = ((i % 4) as f32, (i / 4) as f32);
    let x = 60.0 + col * (lw as f32 + 100.0);
    let y = 120.0 + row * (lh as f32 + 200.0);
    [1.0, 0.0, 0.0, 1.0, x, y]
}

fn stats(v: &mut [f64]) -> (f64, f64) {
    v.sort_by(f64::total_cmp);
    if v.is_empty() {
        return (f64::NAN, f64::NAN);
    }
    (v[v.len() / 2], v[(v.len() * 95 / 100).min(v.len() - 1)])
}

/// A HUD-panel-like element painted into a layer texture (its element scene rendered by the GPU painter).
fn card_layer(device: &wgpu::Device, queue: &wgpu::Queue, w: u32, h: u32, i: usize) -> wgpu::Texture {
    let html = format!(
        r#"<html><head><style>
        body {{ margin: 0; }}
        #card {{ position: absolute; left: 0; top: 0; width: {w}px; height: {h}px; border-radius: 14px; box-sizing: border-box;
                padding: 12px; color: #f4ecd8; font: 15px sans-serif; background: linear-gradient(160deg, rgba(40,32,24,0.92), rgba(18,14,10,0.85));
                border: 2px solid rgba(214,170,90,0.8); }}
        .row {{ display: flex; gap: 8px; margin-top: 8px; }}
        .slot {{ width: 40px; height: 40px; border-radius: 6px; background: rgba(255,255,255,0.08); border: 1px solid rgba(214,170,90,0.5); }}
        .bar {{ height: 10px; border-radius: 5px; background: linear-gradient(90deg, #c33, #e85); margin-top: 10px; width: {bar}%; }}
        </style></head><body><div id="card">Panel {i}: <b>quest log</b><div class="bar"></div>
        <div class="row"><div class="slot"></div><div class="slot"></div><div class="slot"></div><div class="slot"></div></div>
        <p>Gather five embers from the ridge.</p></div></body></html>"#,
        bar = 40 + i * 7
    );
    let mut ui = UiDocument::new(&html, "file:///tmp/", w + 16, h + 16, 1.0);
    ui.render();
    let node = blitz_dom::NodeId::from_u64(ui.by_id("card").expect("card"));
    let scene = element_scene(ui.document(), node, 1.0, 4096);
    let layer = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("bench layer"),
        size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: TARGET_FORMAT,
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    });
    let mut painter = GpuUiPainter::new(device, queue).expect("painter");
    painter.render_element_scenes(&[(&scene, &layer)]).expect("element render");
    layer
}

/// The window's plain composite of a straight-alpha layer (scriptc-host-core window.rs `over_straight`).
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

    /// The layer's bind group, made per frame as the window's composite makes its own.
    fn group(&self, device: &wgpu::Device, layer: &wgpu::Texture) -> wgpu::BindGroup {
        let view = layer.create_view(&Default::default());
        device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &self.layout,
            entries: &[wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&view) }, wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&self.sampler) }],
        })
    }
}
