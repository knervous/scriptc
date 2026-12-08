//! A page's effected elements drawn through the effect pass to a PNG, for judging a look without a window:
//!
//! cargo run --release -p blitz-ui --features gpu-vello --example layer_effects_sheet -- <page.html> <out.png>
//!     [WxH] [scale] [seconds] [materials.png] [level]
//!
//! The page is painted plain, then each element with an id and a `--layer-effect` of its own is drawn over it with its
//! effects at `seconds`, its value `level` at `level` (0..1) and a `hit` a quarter of a second old when `level` is over 0.5. The materials are a
//! column of tiles as a PNG, or a baked KTX2 (layer_effects/materials.rs).

use blitz_ui::UiDocument;
use blitz_ui::gpu_paint::{GpuUiPainter, element_scene};
use blitz_ui::layer_effects::{EffectDraw, EffectList, FrameInputs, LayerEffects, Materials, Position, element_effect_text};
use vello::wgpu;

const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;

fn texture(device: &wgpu::Device, w: u32, h: u32) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: None,
        size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: FORMAT,
        usage: wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    })
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let arg = |i: usize, or: &str| args.get(i).cloned().unwrap_or_else(|| or.to_string());
    let (page, out) = (arg(0, ""), arg(1, "sheet.png"));
    let size = arg(2, "1200x800");
    let (w, h) = size.split_once('x').map(|(w, h)| (w.parse::<u32>().unwrap(), h.parse::<u32>().unwrap())).expect("WxH");
    let (scale, seconds, level) = (arg(3, "1").parse::<f32>().unwrap(), arg(4, "2").parse::<f32>().unwrap(), arg(6, "0").parse::<f32>().unwrap());
    let html = std::fs::read_to_string(&page).expect("the page");
    let base = format!("file:///{}", std::path::absolute(&page).unwrap().display().to_string().replace('\\', "/"));
    let (pw, ph) = ((w as f32 * scale) as u32, (h as f32 * scale) as u32);
    let mut ui = UiDocument::new(&html, &base, pw, ph, scale);
    // The page's images arrive from other threads.
    for _ in 0..30 {
        ui.render();
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle_from_env());
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).expect("an adapter");
    let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor { required_features: adapter.features() & wgpu::Features::TEXTURE_COMPRESSION_BC, ..Default::default() })).expect("a device");
    let mut painter = GpuUiPainter::new(&device, &queue).expect("painter");
    let target = texture(&device, pw, ph);
    let body = ui.by_id("page").expect("an element #page around it all");
    let scene = element_scene(ui.document(), blitz_dom::NodeId::from_u64(body), scale, 8192);
    painter.render_element_scenes(&[(&scene, &target)]).expect("page");

    let materials = args.get(5).filter(|p| !p.is_empty() && *p != "-").map(|p| {
        Materials::from_file(std::fs::read(p).expect("materials").leak(), |file| {
            let mut reader = png::Decoder::new(file).read_info().map_err(|e| e.to_string())?;
            let mut rgba = vec![0; reader.output_buffer_size()];
            let info = reader.next_frame(&mut rgba).map_err(|e| e.to_string())?;
            Ok((info.width, info.height, rgba))
        })
        .expect("materials")
    });
    let mut fx = LayerEffects::new_quick(&device, FORMAT);
    fx.add_full(LayerEffects::full_parts_with(&device, FORMAT, materials));

    let mut layers = Vec::new();
    for i in 0..64 {
        let Some(raw) = ui.by_id(&format!("fx{i}")) else { continue };
        let node = blitz_dom::NodeId::from_u64(raw);
        let Some(list) = element_effect_text(ui.document(), node).and_then(|t| EffectList::parse(&t).map_err(|e| eprintln!("fx{i}: {e}")).ok()) else { continue };
        let n = ui.document().get_node(node).unwrap();
        let (s, at) = (n.final_layout().size, n.absolute_position(0.0, 0.0));
        let layer = texture(&device, (s.width * scale).ceil() as u32, (s.height * scale).ceil() as u32);
        let scene = element_scene(ui.document(), node, scale, 8192);
        painter.render_element_scenes(&[(&scene, &layer)]).expect("element");
        layers.push((i as u64, layer, list, [at.x * scale, at.y * scale]));
    }
    let mut inputs = FrameInputs { level, flash: if level > 0.5 { 0.5 } else { 0.0 }, intensity: 1.0, time: None, fill: Some((0.62, if level > 0.5 { 0.5 } else { 0.62 })), ..Default::default() };
    if level > 0.5 {
        inputs.hits[0] = Some((Position::Percent(50.0), Position::Percent(50.0), 0.25));
        inputs.slosh = Some((1.0, 0.1));
    }
    let draws: Vec<EffectDraw<'_>> = layers
        .iter()
        .map(|(key, layer, effects, at)| EffectDraw { key: *key, layer, content_version: 1, transform: [1.0, 0.0, 0.0, 1.0, at[0].round(), at[1].round()], opacity: 1.0, scale, time: seconds, effects, inputs, bounds: None, clip: None })
        .collect();
    let mut encoder = device.create_command_encoder(&Default::default());
    let prepared = fx.prepare(&device, &queue, &mut encoder, (pw, ph), &draws);
    {
        let view = target.create_view(&Default::default());
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: None,
            color_attachments: &[Some(wgpu::RenderPassColorAttachment { view: &view, depth_slice: None, resolve_target: None, ops: wgpu::Operations { load: wgpu::LoadOp::Load, store: wgpu::StoreOp::Store } })],
            ..Default::default()
        });
        for p in &prepared {
            fx.draw(&mut pass, p, (pw, ph));
        }
    }
    let row = (pw * 4).div_ceil(256) * 256;
    let buffer = device.create_buffer(&wgpu::BufferDescriptor { label: None, size: u64::from(row * ph), usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ, mapped_at_creation: false });
    encoder.copy_texture_to_buffer(
        target.as_image_copy(),
        wgpu::TexelCopyBufferInfo { buffer: &buffer, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: Some(ph) } },
        wgpu::Extent3d { width: pw, height: ph, depth_or_array_layers: 1 },
    );
    queue.submit([encoder.finish()]);
    buffer.slice(..).map_async(wgpu::MapMode::Read, |r| r.unwrap());
    device.poll(wgpu::PollType::wait_indefinitely()).unwrap();
    let data = buffer.slice(..).get_mapped_range().unwrap();
    let mut pixels = Vec::with_capacity((pw * ph * 4) as usize);
    for y in 0..ph as usize {
        pixels.extend_from_slice(&data[y * row as usize..][..pw as usize * 4]);
    }
    let mut png = png::Encoder::new(std::io::BufWriter::new(std::fs::File::create(&out).expect("out")), pw, ph);
    png.set_color(png::ColorType::Rgba);
    png.write_header().unwrap().write_image_data(&pixels).unwrap();
    println!("{out}: {} effected elements", layers.len());
}
