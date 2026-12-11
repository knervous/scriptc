//! A canvas element's "webgpu" context. A frame's texture is made by the first `getCurrentTexture()` and belongs to the
//! page until the window's next frame ([`present`]), which converts it for the document's painter. The texture is
//! cleared and serves the next frame.
//!
//! The window composites one canvas itself ([`layer`]), so its new frames repaint nothing. The document paints the
//! others, and that one where it must, in the canvas's place (blitz-paint `set_canvas_image`).
use super::*;
use crate::page_gpu::Blit;
use blitz_dom::NodeId;
#[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
use blitz_ui::{canvas_layer::CanvasLayer, gpu_paint::CanvasImage};
// Without the window (blitz-ui builds only with it) the document's painter never takes a canvas's frame: no image is
// registered, so `shown` stays empty and no canvas is composited.
#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
type CanvasImage = std::convert::Infallible;
#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
#[derive(Clone, Copy, Default)]
pub struct CanvasLayer;
#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
impl CanvasLayer {
    pub fn in_place(&self) -> bool {
        false
    }
}
use std::collections::HashMap;

pub struct Context {
    node: NodeId,
    state: RefCell<State>,
}

#[derive(Default)]
struct State {
    config: Option<Config>,
    /// This frame's texture and its GPUTexture (held).
    current: Option<(wgpu::Texture, u64)>,
    /// The last frame's texture, cleared.
    spare: Option<wgpu::Texture>,
    blit: Option<Blit>,
    /// Frames presented since the drawing buffer was last replaced: 0 shows nothing.
    frames: u64,
    /// The texture the document's painter knows, its image there and the frame it showed last.
    shown: Option<(wgpu::Texture, CanvasImage, u64)>,
    /// The window's frame that showed the last one ([`FRAME`]).
    last: u64,
    /// GPUTextures to let go at the next frame (the document was in use when they expired).
    expired: Vec<u64>,
}

struct Config {
    device: Rc<Device>,
    /// The GPUDevice (held): `getConfiguration().device`.
    object: u64,
    format: wgpu::TextureFormat,
    usage: u32,
    view_formats: Vec<wgpu::TextureFormat>,
    color_space: String,
    premultiplied: bool,
}

thread_local! {
    /// Each canvas's context (held), by element.
    static CONTEXTS: RefCell<HashMap<NodeId, u64>> = RefCell::new(HashMap::new());
    static LAYER: RefCell<Option<Layer>> = const { RefCell::new(None) };
    /// The window's frames, counted by [`present`].
    static FRAME: Cell<u64> = const { Cell::new(0) };
}

/// The canvas the window composites itself.
#[derive(Clone)]
pub struct Layer {
    node: NodeId,
    pub texture: wgpu::Texture,
    pub image: CanvasImage,
    pub opaque: bool,
    pub layer: CanvasLayer,
}

/// What [`present`] found new.
pub struct Presented {
    /// The document has a canvas to paint.
    pub document: bool,
    /// The window's own canvas has a new frame.
    pub layer: bool,
}

pub const METHODS: &[&str] = &["configure", "unconfigure", "getConfiguration", "getCurrentTexture"];

/// `canvas.getContext("webgpu")`: one context for the element's life.
pub fn context(node: NodeId) -> Value {
    if let Some(r) = CONTEXTS.with(|c| c.borrow().get(&node).copied()) {
        return Value::Object(r);
    }
    let v = object(None, String::new(), It::Context(Context { node, state: RefCell::default() }));
    if let Value::Object(r) = v {
        objects::retain(r);
        CONTEXTS.with(|c| c.borrow_mut().insert(node, r));
    }
    v
}

pub fn has(node: NodeId) -> bool {
    CONTEXTS.with(|c| c.borrow().contains_key(&node))
}

fn each(mut f: impl FnMut(&Context)) {
    let all: Vec<u64> = CONTEXTS.with(|c| c.borrow().values().copied().collect());
    for r in all {
        if let Some(Obj { it: It::Context(c), .. }) = of(&Value::Object(r)).as_deref() {
            f(c);
        }
    }
}

impl State {
    /// The next frame gets a new texture.
    fn expire(&mut self) {
        self.expired.extend(self.current.take().map(|(_, r)| r));
        self.spare = None;
    }

    /// The drawing buffer starts over: nothing shows until the next frame.
    fn replace(&mut self) {
        self.expire();
        self.blit = None;
        self.frames = 0;
    }
}

/// `canvas.width = w` (or height), any value: the last frame stays on the screen until the next, as in Chromium. The
/// document is in use.
pub fn resized(node: NodeId) {
    let Some(r) = CONTEXTS.with(|c| c.borrow().get(&node).copied()) else { return };
    if let Some(Obj { it: It::Context(c), .. }) = of(&Value::Object(r)).as_deref() {
        c.state.borrow_mut().expire();
    }
}

/// The page destroyed a texture: a canvas's frame is not shown.
pub fn destroyed(t: &wgpu::Texture) {
    each(|c| {
        let mut s = c.state.borrow_mut();
        if s.current.as_ref().is_some_and(|(current, _)| current == t) {
            s.replace();
        }
    });
}

pub fn get(c: &Context, name: &str) -> Option<Value> {
    (name == "canvas").then(|| Value::Object(objects::node_ref(c.node)))
}

pub fn call(c: &Context, name: &str, args: &[Value]) -> Result<Value, String> {
    let failed = |why: &str| format!("Failed to execute '{name}' on 'GPUCanvasContext': {why}");
    match name {
        "configure" => {
            let desc = Dict::of(args.first());
            let Value::Object(object) = desc.get("device") else { return Err(failed(&needs("device", "GPUDevice"))) };
            let Some(device) = of(&Value::Object(object)).filter(|o| matches!(o.it, It::Device)).and_then(|o| o.device.clone()) else {
                return Err(failed(&needs("device", "GPUDevice")));
            };
            let Some(format) = word_opt::<wgpu::TextureFormat>(desc, "format")? else { return Err(failed("Failed to read the 'format' property: Required member is undefined.")) };
            if !matches!(format, wgpu::TextureFormat::Bgra8Unorm | wgpu::TextureFormat::Rgba8Unorm | wgpu::TextureFormat::Rgba16Float) {
                return Err(failed(&format!("Unsupported canvas context format '{}'.", format_name(format))));
            }
            let mut view_formats = Vec::new();
            for v in desc.list("viewFormats") {
                let s = objects::to_display(&v);
                view_formats.push(parse(&s).ok_or_else(|| unknown("viewFormats", &s))?);
            }
            let config = Config {
                device,
                object,
                format,
                usage: desc.u32("usage", wgpu::TextureUsages::RENDER_ATTACHMENT.bits()),
                view_formats,
                color_space: desc.str("colorSpace").unwrap_or_else(|| "srgb".into()),
                premultiplied: desc.str("alphaMode").as_deref() == Some("premultiplied"),
            };
            objects::retain(object);
            let old = {
                let mut s = c.state.borrow_mut();
                s.replace();
                s.config.replace(config)
            };
            if let Some(old) = old {
                objects::release(old.object);
            }
        }
        "unconfigure" => {
            let old = {
                let mut s = c.state.borrow_mut();
                s.replace();
                s.config.take()
            };
            if let Some(old) = old {
                objects::release(old.object);
            }
        }
        "getConfiguration" => {
            let s = c.state.borrow();
            let Some(config) = &s.config else { return Ok(Value::Null) };
            let out = values::new_object();
            if let Value::Object(r) = out {
                let formats: Vec<Value> = config.view_formats.iter().map(|f| Value::Str(format_name(*f))).collect();
                values::set(r, "alphaMode", Value::Str(if config.premultiplied { "premultiplied" } else { "opaque" }.into()))?;
                values::set(r, "colorSpace", Value::Str(config.color_space.clone()))?;
                values::set(r, "device", Value::Object(config.object))?;
                values::set(r, "format", Value::Str(format_name(config.format)))?;
                values::set(r, "usage", Value::Number(f64::from(config.usage)))?;
                values::set(r, "viewFormats", values::new_array(&formats))?;
            }
            return Ok(out);
        }
        "getCurrentTexture" => {
            let mut s = c.state.borrow_mut();
            if let Some((_, r)) = &s.current {
                return Ok(Value::Object(*r));
            }
            let Some(config) = &s.config else {
                return Err(abi::throw(values::new_error("InvalidStateError", &failed("context is not configured"))));
            };
            let (width, height) = crate::dom::canvas_buffer(c.node).unwrap_or((1, 1));
            let device = config.device.clone();
            // The conversion reads the texture and the next frame clears it, whatever the page asked for.
            let usage = wgpu::TextureUsages::from_bits_truncate(config.usage) | wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT;
            let texture = match s.spare.clone() {
                Some(t) => Some(t),
                None => guard(&device, || {
                    device.device.create_texture(&wgpu::TextureDescriptor {
                        label: Some("canvas"),
                        size: wgpu::Extent3d { width, height, depth_or_array_layers: 1 },
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: config.format,
                        usage,
                        view_formats: &config.view_formats,
                    })
                }),
            };
            let Some(texture) = texture else { return Err(failed("no texture")) };
            let v = object(Some(&device), String::new(), It::Texture(texture.clone()));
            if let Value::Object(r) = v {
                objects::retain(r);
                s.current = Some((texture, r));
            }
            return Ok(v);
        }
        _ => return Err(format!("GPUCanvasContext.{name} is not a function")),
    }
    Ok(Value::Undefined)
}

/// The window's frame: what the page drew in each canvas is converted for the document's painter, and its texture is
/// no longer the page's.
/// Whether the page has a WebGPU canvas context (an idle window keeps its display link running for it).
pub fn any() -> bool {
    CONTEXTS.with(|c| !c.borrow().is_empty())
}

pub fn present() -> Presented {
    let frame = FRAME.with(|f| {
        f.set(f.get() + 1);
        f.get()
    });
    let layered = LAYER.with(|l| l.borrow().as_ref().filter(|l| !l.layer.in_place()).map(|l| l.texture.clone()));
    let gone: Vec<(NodeId, u64)> = CONTEXTS.with(|c| {
        let mut c = c.borrow_mut();
        if c.is_empty() {
            return Vec::new();
        }
        let gone: Vec<_> = c.iter().filter(|(n, _)| crate::dom::canvas_buffer(**n).is_none()).map(|(n, r)| (*n, *r)).collect();
        for (n, _) in &gone {
            c.remove(n);
        }
        gone
    });
    for (node, r) in gone {
        blitz_paint::set_canvas_image(node, None);
        objects::release(r);
    }
    let mut new = Presented { document: false, layer: false };
    let mut expired = Vec::new();
    each(|c| {
        let mut s = c.state.borrow_mut();
        let s = &mut *s;
        expired.append(&mut s.expired);
        if let (Some((texture, r)), Some(config)) = (s.current.take(), &s.config) {
            expired.push(r);
            let device = &config.device;
            guard(device, || {
                flush_uploads();
                times::frame(device);
                let blit = s.blit.get_or_insert_with(|| Blit::new(&device.device, texture.width(), texture.height()));
                let mut encoder = device.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("canvas frame") });
                blit.record(&device.device, &mut encoder, &texture, usize::from(config.premultiplied));
                let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
                drop(encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("canvas cleared"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &view,
                        depth_slice: None,
                        resolve_target: None,
                        ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT), store: wgpu::StoreOp::Store },
                    })],
                    ..Default::default()
                }));
                device.queue.submit([encoder.finish()]);
            });
            s.spare = Some(texture);
            s.frames += 1;
            s.last = frame;
        }
        if s.shown.as_ref().map_or(s.frames != 0, |(_, _, at)| *at != s.frames) {
            if s.frames != 0 && layered.is_some() && s.blit.as_ref().map(|b| b.target()) == layered.as_ref() {
                new.layer = true;
            } else {
                crate::dom::repaint_node(c.node);
                new.document = true;
            }
        }
    });
    for r in expired {
        objects::release(r);
    }
    new
}

/// The canvas the window composites, after [`register`], and whether it is another than in the last frame (the
/// document is then painted whole). `on`: the window can composite one. The largest canvas with a new frame is taken;
/// it keeps its place until it is gone, or a larger one draws, or it has been still for a second and another draws.
#[cfg_attr(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))), allow(unused_variables, unreachable_code))]
pub fn layer(on: bool) -> (Option<Layer>, bool) {
    static ENABLED: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    let on = on && *ENABLED.get_or_init(|| std::env::var("SCRIPTC_HOST_CANVAS_LAYER").as_deref() != Ok("0"));
    let frame = FRAME.with(Cell::get);
    let old = LAYER.with(|l| l.borrow_mut().take());
    let (mut now, mut best): (Option<(Layer, u64)>, Option<(Layer, u64)>) = (None, None);
    let area = |l: &Layer| u64::from(l.texture.width()) * u64::from(l.texture.height());
    each(|c| {
        let s = c.state.borrow();
        let (Some((texture, image, _)), Some(config), true) = (&s.shown, &s.config, on) else { return };
        let this = Layer { node: c.node, texture: texture.clone(), image: image.clone(), opaque: !config.premultiplied, layer: CanvasLayer::default() };
        if let Some(old) = old.as_ref().filter(|o| o.node == c.node && o.texture == this.texture && o.opaque == this.opaque) {
            now = Some((old.clone(), s.last));
        } else if s.last == frame && best.as_ref().is_none_or(|(b, _)| area(b) < area(&this)) {
            best = Some((this, s.last));
        }
    });
    let keep = match (&now, &best) {
        (Some((n, last)), Some((b, _))) => area(b) <= area(n) && frame - last < 60,
        (Some(_), None) => true,
        _ => false,
    };
    let next = if keep { now } else { best }.map(|(l, _)| l);
    LAYER.with(|l| l.borrow_mut().clone_from(&next));
    let other = !keep && (old.is_some() || next.is_some());
    (next, other)
}

/// Where the paint left the window's canvas.
pub fn placed(layer: CanvasLayer) {
    LAYER.with(|l| {
        if let Some(l) = l.borrow_mut().as_mut() {
            l.layer = layer;
        }
    });
}

/// Each canvas's newest frame handed to the document's painter, before it paints.
#[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
pub fn register(painter: &mut blitz_ui::gpu_paint::GpuUiPainter) {
    each(|c| {
        let mut s = c.state.borrow_mut();
        let s = &mut *s;
        let now = s.blit.as_ref().filter(|_| s.frames != 0).map(|b| b.target().clone());
        if let (Some((texture, image, at)), Some(now)) = (&mut s.shown, &now)
            && texture == now
        {
            if *at != s.frames {
                *at = s.frames;
                painter.texture_changed(image);
            }
            return;
        }
        if let Some((_, image, _)) = s.shown.take() {
            painter.unregister_texture(image);
            blitz_paint::set_canvas_image(c.node, None);
            crate::dom::repaint_node(c.node);
        }
        if let Some(now) = now {
            let image = painter.register_texture(now.clone());
            blitz_paint::set_canvas_image(c.node, Some(image.clone()));
            crate::dom::repaint_node(c.node);
            s.shown = Some((now, image, s.frames));
        }
    });
}

/// What the canvas shows, or will show once this frame is presented, read back (toDataURL, drawImage).
pub fn read(node: NodeId) -> Option<crate::bitmap::Pixels> {
    let r = CONTEXTS.with(|c| c.borrow().get(&node).copied())?;
    let o = of(&Value::Object(r))?;
    let It::Context(c) = &o.it else { return None };
    let s = c.state.borrow();
    let config = s.config.as_ref()?;
    let Device { device, queue, .. } = &*config.device;
    guard(&config.device, || {
        flush_uploads();
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("canvas read") });
        let texture = match &s.current {
            Some((t, _)) => {
                let mut blit = Blit::new(device, t.width(), t.height());
                blit.record(device, &mut encoder, t, usize::from(config.premultiplied));
                blit.target().clone()
            }
            None => s.blit.as_ref().filter(|_| s.frames != 0)?.target().clone(),
        };
        let (width, height) = (texture.width(), texture.height());
        let row = (width * 4).next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT);
        let buffer = device.create_buffer(&wgpu::BufferDescriptor { label: Some("canvas read"), size: u64::from(row) * u64::from(height), usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
        encoder.copy_texture_to_buffer(
            texture.as_image_copy(),
            wgpu::TexelCopyBufferInfo { buffer: &buffer, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: None } },
            texture.size(),
        );
        queue.submit([encoder.finish()]);
        buffer.map_async(wgpu::MapMode::Read, .., |_| {});
        device.poll(wgpu::PollType::wait_indefinitely()).ok()?;
        let bytes = buffer.get_mapped_range(..).ok()?;
        let rgba = bytes.chunks_exact(row as usize).flat_map(|r| &r[..width as usize * 4]).copied().collect();
        Some(crate::bitmap::Pixels { width, height, rgba: std::sync::Arc::new(rgba), premultiplied: false })
    })
    .flatten()
}
