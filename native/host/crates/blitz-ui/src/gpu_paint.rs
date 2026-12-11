//! The UI drawn on the GPU: blitz-paint records into a Vello scene and Vello renders it on
//! the host's own wgpu device straight into the texture the host composites, so no pixel
//! comes back to the CPU and nothing is uploaded. Paint damage still applies: a frame
//! repaints only the regions its resolve damaged, each rendered into a scratch texture and
//! copied into place (Vello renders whole targets, so a region needs its own).
//!
//! Vello writes straight (unpremultiplied) alpha into `Rgba8Unorm` storage textures; the
//! host blends the target as straight alpha, unlike vello_cpu's premultiplied buffers.

use std::sync::Arc;
use std::time::Instant;

use anyrender::{Filter, NormalizedCoord, Paint, PaintRef, PaintScene, RenderContext};
use anyrender_vello::VelloScenePainter;
use kurbo::{Affine, Rect, Shape, Stroke};
use vello::peniko::{BlendMode, Color, Fill, FontData, ImageBrush, StyleRef};
use blitz_paint::paint_scene_region;
use vello::wgpu;

use crate::canvas_layer::{CanvasLayer, CanvasPlace, Met, Split, around};
use crate::gpu_filter::{self, FilterPasses, Job, Recording};
use crate::{PaintDamage, PaintProfile};

/// The format Vello renders into (and so the format of the host's target).
pub const TARGET_FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
/// The usages the host's target needs: Vello stores into it, regions are copied into it.
pub const TARGET_USAGE: wgpu::TextureUsages = wgpu::TextureUsages::STORAGE_BINDING.union(wgpu::TextureUsages::COPY_DST);

/// An element image's scene ([`element_scene`]): a Vello scene, which another thread may render.
pub type ElementScene = vello::Scene;

/// One element's image as a Vello scene, its border box at the origin (HTML-in-Canvas's element image, as
/// [`GpuUiPainter::paint_element`] paints it): the half of an element image that reads the document, made on its thread,
/// for a painter on another to render ([`GpuUiPainter::render_element_scenes`]). `extent` (device px) bounds what is
/// recorded; the render clips to the target. The document is resolved.
pub fn element_scene(doc: &blitz_dom::BaseDocument, node: blitz_dom::NodeId, scale: f32, extent: u32) -> vello::Scene {
    let mut scene = vello::Scene::new();
    {
        let mut painter = VelloScenePainter::new(&mut scene);
        blitz_paint::paint_element(&mut painter, doc, node, f64::from(scale), extent, extent);
    }
    scene
}

/// Vello on one device, its scene and the region scratch texture.
/// An embedder's texture registered with the painter ([`GpuUiPainter::register_texture`]).
pub type CanvasImage = vello::peniko::ImageData;

pub struct GpuUiPainter {
    device: wgpu::Device,
    queue: wgpu::Queue,
    renderer: vello::Renderer,
    scene: vello::Scene,
    /// What a split paint draws over the canvas ([`Self::paint_damage_around`]).
    over_scene: vello::Scene,
    /// Grows to the largest region painted (Vello clips to the render size it is given).
    scratch: Option<(wgpu::Texture, wgpu::TextureView)>,
    /// What the paints recorded (profiling) and what kinds of command they leave out.
    pub census: Census,
    pub skip: Skip,
    /// The element images painted since the host last took it.
    pub elements: ElementProfile,
    /// The compositor layers' textures painted ([`Self::paint_layer`]) since the host last took it.
    pub layers: LayerProfile,
    /// Vello's antialiasing (VELLO_AA: area, msaa8, msaa16; area by default).
    aa: vello::AaConfig,
    /// VELLO_EMPTY=1: encode no commands (an empty scene), to tell Vello's pipeline from what a page draws.
    empty: bool,
    /// CSS filters' passes (gpu_filter.rs), made at the first paint with a filter. BLITZ_UI_FILTERS=0 draws filtered
    /// layers as if they had none, as before.
    filters: Option<FilterPasses>,
    filters_on: bool,
    /// The placeholder images filtered layers draw as, kept paint to paint (gpu_filter `Placeholders`).
    placeholders: gpu_filter::Placeholders,
}

/// Kinds of paint command a profile can leave out, to see what each costs the GPU.
#[derive(Clone, Copy, Debug, Default)]
pub struct Skip {
    pub images: bool,
    pub text: bool,
    pub shadows: bool,
    /// Layers with opacity, a blend or a filter become plain clips.
    pub layers: bool,
    /// Clip layers are dropped (content then paints unclipped).
    pub clips: bool,
    pub gradients: bool,
}

impl Skip {
    /// From a comma list: images, text, shadows, layers, clips, gradients.
    pub fn parse(list: &str) -> Skip {
        let has = |k: &str| list.split(',').any(|w| w.trim() == k);
        Skip { images: has("images"), text: has("text"), shadows: has("shadows"), layers: has("layers"), clips: has("clips"), gradients: has("gradients") }
    }
}

/// Element images painted ([`GpuUiPainter::paint_element`], [`GpuUiPainter::paint_elements`]) and where their CPU time
/// went, since it was last taken: the scene's encoding from the document, Vello's render (encoding and submission; the
/// GPU's work is not waited for) and the copies out of an atlas.
#[derive(Clone, Copy, Debug, Default)]
pub struct ElementProfile {
    pub elements: u64,
    pub renders: u64,
    pub scene_ns: u64,
    pub render_ns: u64,
    pub copy_ns: u64,
}

/// Compositor layers' textures painted ([`GpuUiPainter::paint_layer`]) since it was last taken: how many, their pixels,
/// and the CPU time of the scenes' encoding from the document and of Vello's render (encoding and submission).
#[derive(Clone, Copy, Debug, Default)]
pub struct LayerProfile {
    pub paints: u64,
    /// Vello renders the paints took ([`GpuUiPainter::paint_layers`] shares one among several).
    pub renders: u64,
    pub pixels: u64,
    pub scene_ns: u64,
    pub render_ns: u64,
}

/// A compositor layer's texture to paint ([`GpuUiPainter::paint_layers`]): the element `node` under `transform` (its
/// border-box space to the target's pixels) into `target`, only `region` of it (x, y, width, height; None: all of it).
pub struct LayerJob<'t> {
    pub node: blitz_dom::NodeId,
    pub transform: Affine,
    pub target: &'t wgpu::Texture,
    pub region: Option<(u32, u32, u32, u32)>,
}

/// Commands recorded by kind, over every paint since it was last cleared.
#[derive(Clone, Copy, Debug, Default)]
pub struct Census {
    pub fills: u64,
    pub strokes: u64,
    pub gradients: u64,
    /// Image fills and the image pixels they sample (the images' own size).
    pub images: u64,
    pub image_pixels: u64,
    pub glyph_runs: u64,
    pub glyphs: u64,
    pub shadows: u64,
    /// Layers with opacity, a blend or a filter; and plain clip layers.
    pub layers: u64,
    pub clips: u64,
    /// Of `layers`: those at full opacity, normal blend, no filter (a clip in effect).
    pub plain_layers: u64,
}

/// A scene painter that counts what passes through it and leaves out what `skip` names; a layer with a CSS filter is
/// recorded into a scene of its own (gpu_filter.rs) and drawn as the image its job makes.
struct Filtered<'p, P: PaintScene> {
    inner: &'p mut P,
    census: &'p mut Census,
    skip: Skip,
    /// Per pushed layer: where its pop goes.
    pushed: Vec<Pushed>,
    /// Filtered layers being recorded, innermost last: what is drawn goes to the last.
    recording: Vec<Recording>,
    /// Filtered layers recorded whole, for gpu_filter to render before the page's scene.
    jobs: &'p mut Vec<Job>,
    /// The region painted, in its own space (device pixels): a filtered layer is cut to it, less a margin for blur.
    bounds: Rect,
    /// Whether filters are drawn (BLITZ_UI_FILTERS=0: no).
    filters: bool,
    /// The images filtered layers draw as, reused paint to paint (gpu_filter `Placeholders`).
    placeholders: &'p mut gpu_filter::Placeholders,
    /// The canvas a window composites ([`GpuUiPainter::paint_damage_around`]), and whether a filtered layer drew it.
    canvas: Option<u64>,
    canvas_filtered: bool,
}

/// Where a pushed layer went, so its pop follows.
#[derive(Clone, Copy)]
enum Pushed {
    /// The page's scene.
    Inner,
    /// The innermost recording's scene.
    Recorded,
    /// Nowhere (skipped).
    Skipped,
    /// It is a recording of its own.
    Filter,
}

/// How far past the painted region a filtered layer keeps its content (device pixels): what a blur or shadow there draws
/// into the region.
const FILTER_MARGIN: f64 = 96.0;

/// Runs `$body` with `$p` the painter what is drawn now goes to: the innermost recording's, else the page's.
macro_rules! target {
    ($self:ident, |$p:ident| $body:expr) => {
        if let Some(rec) = $self.recording.last_mut() {
            #[allow(unused_mut)]
            let mut $p = VelloScenePainter::new(&mut rec.scene);
            $body
        } else {
            let $p = &mut *$self.inner;
            $body
        }
    };
}

impl<P: PaintScene> RenderContext for Filtered<'_, P> {}

impl<P: PaintScene> PaintScene for Filtered<'_, P> {
    fn reset(&mut self) {
        self.inner.reset();
    }

    fn push_layer(&mut self, fill: Fill, blend: impl Into<BlendMode>, alpha: f32, transform: Affine, clip: &impl Shape, filter: Option<Arc<Filter>>, backdrop_filter: Option<Arc<Filter>>) {
        self.census.layers += 1;
        let blend = blend.into();
        if alpha >= 1.0 && blend == BlendMode::default() && filter.is_none() && backdrop_filter.is_none() {
            self.census.plain_layers += 1;
        }
        if self.skip.layers {
            self.push_clip_layer(fill, transform, clip);
            return;
        }
        if self.filters
            && let Some(filter) = filter.as_ref().filter(|f| gpu_filter::has_effect(f))
        {
            // Its content in a scene of its own, on whole pixels, cut to the region (less a margin) and to the largest
            // side a job takes.
            let mut bbox = transform.transform_rect_bbox(clip.bounding_box()).intersect(self.bounds.inflate(FILTER_MARGIN, FILTER_MARGIN)).expand();
            if bbox.width() > gpu_filter::MAX_SIDE || bbox.height() > gpu_filter::MAX_SIDE {
                bbox = bbox.intersect(self.bounds).expand();
            }
            let c = transform.as_coeffs();
            self.recording.push(Recording {
                scene: vello::Scene::new(),
                bbox,
                filter: filter.clone(),
                transform: Affine::new([c[0], c[1], c[2], c[3], 0.0, 0.0]),
                level: self.recording.len(),
                alpha,
                blend,
            });
            self.pushed.push(Pushed::Filter);
            return;
        }
        let to = if self.recording.is_empty() { Pushed::Inner } else { Pushed::Recorded };
        self.pushed.push(to);
        target!(self, |p| p.push_layer(fill, blend, alpha, transform, clip, filter.clone(), backdrop_filter.clone()));
    }

    fn push_clip_layer(&mut self, fill: Fill, transform: Affine, clip: &impl Shape) {
        self.census.clips += 1;
        if self.skip.clips {
            self.pushed.push(Pushed::Skipped);
            return;
        }
        self.pushed.push(if self.recording.is_empty() { Pushed::Inner } else { Pushed::Recorded });
        target!(self, |p| p.push_clip_layer(fill, transform, clip));
    }

    fn pop_layer(&mut self) {
        match self.pushed.pop().unwrap_or(Pushed::Inner) {
            Pushed::Inner => self.inner.pop_layer(),
            Pushed::Recorded => {
                if let Some(rec) = self.recording.last_mut() {
                    VelloScenePainter::new(&mut rec.scene).pop_layer();
                }
            }
            Pushed::Skipped => {}
            Pushed::Filter => {
                let Some(rec) = self.recording.pop() else { return };
                if rec.bbox.width() < 1.0 || rec.bbox.height() < 1.0 {
                    return;
                }
                // Where it was, the image its job makes (its opacity and blend applied to the filtered whole).
                let (w, h) = (rec.bbox.width() as u32, rec.bbox.height() as u32);
                let image = self.placeholders.take(w, h);
                let brush = ImageBrush::new(image.clone());
                let origin = Affine::translate((rec.bbox.x0, rec.bbox.y0));
                let layered = rec.alpha < 1.0 || rec.blend != BlendMode::default();
                let (alpha, blend, bbox) = (rec.alpha, rec.blend, rec.bbox);
                target!(self, |p| {
                    if layered {
                        p.push_layer(Fill::NonZero, blend, alpha, Affine::IDENTITY, &bbox, None, None);
                    }
                    p.draw_image(brush.as_ref(), origin);
                    if layered {
                        p.pop_layer();
                    }
                });
                self.jobs.push(Job { recording: rec, image });
            }
        }
    }

    fn stroke<'a>(&mut self, style: &Stroke, transform: Affine, brush: impl Into<PaintRef<'a>>, brush_transform: Option<Affine>, shape: &impl Shape) {
        self.census.strokes += 1;
        let brush = brush.into();
        if self.keep(&brush) {
            target!(self, |p| p.stroke(style, transform, brush, brush_transform, shape));
        }
    }

    fn fill<'a>(&mut self, style: Fill, transform: Affine, brush: impl Into<PaintRef<'a>>, brush_transform: Option<Affine>, shape: &impl Shape) {
        self.census.fills += 1;
        let brush = brush.into();
        if let (Some(canvas), Paint::Image(i), false) = (self.canvas, &brush, self.recording.is_empty()) {
            self.canvas_filtered |= i.image.data.id() == canvas;
        }
        if self.keep(&brush) {
            target!(self, |p| p.fill(style, transform, brush, brush_transform, shape));
        }
    }

    fn draw_glyphs<'a, 's: 'a>(
        &'s mut self,
        font: &'a FontData,
        font_size: f32,
        hint: bool,
        normalized_coords: &'a [NormalizedCoord],
        embolden: kurbo::Vec2,
        style: impl Into<StyleRef<'a>>,
        brush: impl Into<PaintRef<'a>>,
        brush_alpha: f32,
        transform: Affine,
        glyph_transform: Option<Affine>,
        glyphs: impl Iterator<Item = anyrender::Glyph> + Clone,
    ) {
        self.census.glyph_runs += 1;
        self.census.glyphs += glyphs.clone().count() as u64;
        if !self.skip.text {
            let (style, brush) = (style.into(), brush.into());
            target!(self, |p| p.draw_glyphs(font, font_size, hint, normalized_coords, embolden, style, brush, brush_alpha, transform, glyph_transform, glyphs));
        }
    }

    fn draw_box_shadow(&mut self, transform: Affine, rect: Rect, brush: Color, radius: f64, std_dev: f64) {
        self.census.shadows += 1;
        if !self.skip.shadows {
            target!(self, |p| p.draw_box_shadow(transform, rect, brush, radius, std_dev));
        }
    }
}

impl<P: PaintScene> Filtered<'_, P> {
    /// Counts a brush's kind; whether `skip` lets it through.
    fn keep(&mut self, brush: &PaintRef<'_>) -> bool {
        match brush {
            Paint::Image(image) => {
                self.census.images += 1;
                self.census.image_pixels += image.image.width as u64 * image.image.height as u64;
                !self.skip.images
            }
            Paint::Gradient(_) => {
                self.census.gradients += 1;
                !self.skip.gradients
            }
            _ => true,
        }
    }
}

impl GpuUiPainter {
    /// Drops Vello's pooled scratch buffers (about 165 MB at fixed sizes: vendor/vello/PROVENANCE.md), and nothing
    /// else the painter or anyone else holds (textures, atlases, pipelines stay). The next paint allocates them again.
    /// Answers the bytes dropped.
    pub fn release_vello_pool(&mut self) -> u64 {
        self.renderer.release_pool()
    }

    /// Vello's pipelines on `device` (compiled once here: tens of ms).
    ///
    /// Bisecting a device that fails under Vello (on Mali GPUs): VELLO_CPU=1 runs Vello's
    /// stages before the fine rasterizer on the CPU; VELLO_AA picks the antialiasing; VELLO_SKIP leaves
    /// out kinds of command ([`Skip::parse`]); VELLO_EMPTY=1 paints nothing.
    pub fn new(device: &wgpu::Device, queue: &wgpu::Queue) -> Result<GpuUiPainter, String> {
        // Vello's stages run on the GPU everywhere. On Android's Mali-G715 they lost the device until the vendored
        // vello_shaders stopped reading workgroup arrays at [i - 1u] inside select() (vendor/vello_shaders/PROVENANCE.md);
        // VELLO_CPU=1 runs them on the CPU, VELLO_GPU_FROM=<stage> only those before <stage>.
        let use_cpu = std::env::var("VELLO_CPU").as_deref() == Ok("1");
        let (aa, support) = match std::env::var("VELLO_AA").as_deref() {
            Ok("msaa8") => (vello::AaConfig::Msaa8, vello::AaSupport { area: false, msaa8: true, msaa16: false }),
            Ok("msaa16") => (vello::AaConfig::Msaa16, vello::AaSupport { area: false, msaa8: false, msaa16: true }),
            _ => (vello::AaConfig::Area, vello::AaSupport::area_only()),
        };
        let skip = std::env::var("VELLO_SKIP").map(|s| Skip::parse(&s)).unwrap_or_default();
        let empty = std::env::var("VELLO_EMPTY").as_deref() == Ok("1");
        if use_cpu || empty || std::env::var_os("VELLO_AA").is_some() || std::env::var_os("VELLO_SKIP").is_some() {
            println!("vello: cpu stages {use_cpu}, aa {aa:?}, skip {skip:?}, empty {empty}");
        }
        let renderer = vello::Renderer::new(device, vello::RendererOptions { use_cpu, antialiasing_support: support, num_init_threads: None, pipeline_cache: None })
            .map_err(|e| format!("vello: {e}"))?;
        let filters_on = std::env::var("BLITZ_UI_FILTERS").as_deref() != Ok("0");
        Ok(GpuUiPainter { device: device.clone(), queue: queue.clone(), renderer, scene: vello::Scene::new(), over_scene: vello::Scene::new(), scratch: None, census: Census::default(), skip, elements: ElementProfile::default(), layers: LayerProfile::default(), aa, empty, filters: None, filters_on, placeholders: gpu_filter::Placeholders::default() })
    }

    /// An embedder's texture as an image this painter's scenes draw (a canvas's content: blitz-paint
    /// `set_canvas_image`). It must be `Rgba8Unorm` with `COPY_SRC`, its alpha straight: Vello copies it into its image
    /// atlas at a render that uses it. [`texture_changed`](Self::texture_changed) after its content changes,
    /// [`unregister_texture`](Self::unregister_texture) when it is gone.
    pub fn register_texture(&mut self, texture: wgpu::Texture) -> vello::peniko::ImageData {
        self.renderer.register_texture(texture)
    }

    /// A registered texture's content changed: the next render that draws it copies it again.
    pub fn texture_changed(&mut self, image: &vello::peniko::ImageData) {
        self.renderer.mark_override_image_dirty(image);
    }

    /// HTML-in-Canvas's element image (`drawElementImageToTexture`): the element `node`'s subtree alone, its border box
    /// at the origin (blitz-paint `paint_element`), rendered at `scale` into `target` at the target's size. `target` is
    /// [`TARGET_FORMAT`] with `STORAGE_BINDING` (rendered into directly) or `COPY_DST` (through the scratch texture);
    /// another format is refused. CSS filters on the subtree draw unfiltered. Styles and layout must be resolved.
    pub fn paint_element(&mut self, doc: &blitz_dom::BaseDocument, node: blitz_dom::NodeId, scale: f32, target: &wgpu::Texture) -> Result<(), String> {
        let (w, h) = (target.width(), target.height());
        if target.format() != TARGET_FORMAT {
            return Err(format!("element image into a {:?} texture (the painter writes {:?})", target.format(), TARGET_FORMAT));
        }
        let started = Instant::now();
        self.scene.reset();
        {
            let mut painter = VelloScenePainter::new(&mut self.scene);
            blitz_paint::paint_element(&mut painter, doc, node, f64::from(scale), w, h);
        }
        let encoded = Instant::now();
        self.elements.elements += 1;
        self.elements.renders += 1;
        self.elements.scene_ns += encoded.duration_since(started).as_nanos() as u64;
        let params = vello::RenderParams { base_color: Color::TRANSPARENT, width: w, height: h, antialiasing_method: self.aa };
        let result = if target.usage().contains(wgpu::TextureUsages::STORAGE_BINDING) {
            let view = target.create_view(&wgpu::TextureViewDescriptor::default());
            self.renderer.render_to_texture(&self.device, &self.queue, &self.scene, &view, &params).map_err(|e| e.to_string())
        } else if target.usage().contains(wgpu::TextureUsages::COPY_DST) {
            let view = self.scratch(w, h);
            self.renderer.render_to_texture(&self.device, &self.queue, &self.scene, &view, &params).map_err(|e| e.to_string()).map(|()| {
                let scratch = &self.scratch.as_ref().unwrap().0;
                let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("element image") });
                encoder.copy_texture_to_texture(scratch.as_image_copy(), target.as_image_copy(), wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 });
                self.queue.submit([encoder.finish()]);
            })
        } else {
            Err("element image into a texture with neither STORAGE_BINDING nor COPY_DST".into())
        };
        self.elements.render_ns += encoded.elapsed().as_nanos() as u64;
        self.scene.reset();
        result
    }

    /// Several element images at once, in order: [`Self::paint_element`] for each, but as one Vello scene with each
    /// element in its own slot of an atlas (blitz-paint `paint_element_at`, which clips each to its slot), one render
    /// into the scratch texture, and one submission of copies out to the targets. Each render of its own pays Vello's
    /// fixed cost (its dispatches, buffers and submit) for what is often a small card. A target the copy cannot write
    /// (no COPY_DST), or one larger than the atlas can hold, is painted alone. The same target twice gets the later
    /// element, as one at a time would leave it.
    pub fn paint_elements(&mut self, doc: &blitz_dom::BaseDocument, items: &[(blitz_dom::NodeId, &wgpu::Texture)], scale: f32) -> Result<(), String> {
        let (alone, atlases) = self.pack(items.iter().map(|(_, t)| *t))?;
        // Order matters only for the same target twice. A target's usage and size decide whether it is painted alone,
        // so the same target is always in the same group: the alone ones in order, then the atlases in order, keeps it.
        for index in alone {
            let (node, target) = items[index];
            self.paint_element(doc, node, scale, target)?;
        }
        for (slots, aw, ah) in atlases {
            let started = Instant::now();
            self.scene.reset();
            {
                let mut painter = VelloScenePainter::new(&mut self.scene);
                for &(index, sx, sy) in &slots {
                    let (node, target) = items[index];
                    blitz_paint::paint_element_at(&mut painter, doc, node, f64::from(scale), target.width(), target.height(), f64::from(sx), f64::from(sy));
                }
            }
            let encoded = Instant::now();
            let view = self.scratch(aw, ah);
            let params = vello::RenderParams { base_color: Color::TRANSPARENT, width: aw, height: ah, antialiasing_method: self.aa };
            let rendered = self.renderer.render_to_texture(&self.device, &self.queue, &self.scene, &view, &params).map_err(|e| e.to_string());
            self.scene.reset();
            let copying = Instant::now();
            rendered?;
            let scratch = &self.scratch.as_ref().unwrap().0;
            let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("element images") });
            for &(index, sx, sy) in &slots {
                let target = items[index].1;
                let src = wgpu::TexelCopyTextureInfo { texture: scratch, mip_level: 0, origin: wgpu::Origin3d { x: sx, y: sy, z: 0 }, aspect: wgpu::TextureAspect::All };
                encoder.copy_texture_to_texture(src, target.as_image_copy(), wgpu::Extent3d { width: target.width(), height: target.height(), depth_or_array_layers: 1 });
            }
            self.queue.submit([encoder.finish()]);
            let e = &mut self.elements;
            e.elements += slots.len() as u64;
            e.renders += 1;
            e.scene_ns += encoded.duration_since(started).as_nanos() as u64;
            e.render_ns += copying.duration_since(encoded).as_nanos() as u64;
            e.copy_ns += copying.elapsed().as_nanos() as u64;
        }
        Ok(())
    }

    /// Where a run of element images goes ([`Self::paint_elements`]): shelf packing in order, a row up to SHELF wide (or
    /// the widest item), a new atlas when the height would pass the device's limit. Answers the items painted alone (a
    /// target the copy cannot write, or too large) and each atlas (its slots as item, x, y; its width; its height).
    #[allow(clippy::type_complexity)]
    fn pack<'t>(&self, targets: impl Iterator<Item = &'t wgpu::Texture> + Clone) -> Result<(Vec<usize>, Vec<(Vec<(usize, u32, u32)>, u32, u32)>), String> {
        let max = self.device.limits().max_texture_dimension_2d;
        const SHELF: u32 = 2048;
        let shelf = targets.clone().map(|t| t.width()).filter(|&w| w <= max).max().unwrap_or(0).max(SHELF).min(max);
        let mut atlases: Vec<(Vec<(usize, u32, u32)>, u32, u32)> = Vec::new();
        let mut alone: Vec<usize> = Vec::new();
        let (mut x, mut y, mut row) = (0u32, 0u32, 0u32);
        for (index, target) in targets.enumerate() {
            let (w, h) = (target.width(), target.height());
            if target.format() != TARGET_FORMAT {
                return Err(format!("element image into a {:?} texture (the painter writes {:?})", target.format(), TARGET_FORMAT));
            }
            if !target.usage().contains(wgpu::TextureUsages::COPY_DST) || w > shelf || h > max || w == 0 || h == 0 {
                alone.push(index);
                continue;
            }
            if x + w > shelf {
                (x, y, row) = (0, y + row, 0);
            }
            if atlases.is_empty() || y + h > max {
                atlases.push((Vec::new(), 0, 0));
                (x, y, row) = (0, 0, 0);
            }
            let atlas = atlases.last_mut().unwrap();
            atlas.0.push((index, x, y));
            atlas.1 = atlas.1.max(x + w);
            atlas.2 = atlas.2.max(y + h);
            x += w;
            row = row.max(h);
        }
        Ok((alone, atlases))
    }

    /// Element images whose scenes were made elsewhere ([`element_scene`], on the document's thread), rendered here into
    /// their targets in order: [`Self::paint_elements`]'s second half, for a painter on a thread of its own. Each scene
    /// is clipped to its target's box at its border box's origin, as `paint_elements` clips each slot; the same packing
    /// shares one Vello render among them.
    pub fn render_element_scenes(&mut self, items: &[(&vello::Scene, &wgpu::Texture)]) -> Result<(), String> {
        let (alone, atlases) = self.pack(items.iter().map(|(_, t)| *t))?;
        for index in alone {
            let (scene, target) = items[index];
            let started = Instant::now();
            let result = self.render_into(scene, target);
            self.elements.elements += 1;
            self.elements.renders += 1;
            self.elements.render_ns += started.elapsed().as_nanos() as u64;
            result?;
        }
        for (slots, aw, ah) in atlases {
            let started = Instant::now();
            self.scene.reset();
            for &(index, sx, sy) in &slots {
                let (scene, target) = items[index];
                let (x, y) = (f64::from(sx), f64::from(sy));
                let slot = Rect::new(x, y, x + f64::from(target.width()), y + f64::from(target.height()));
                self.scene.push_clip_layer(Fill::NonZero, Affine::IDENTITY, &slot);
                self.scene.append(scene, Some(Affine::translate((x, y))));
                self.scene.pop_layer();
            }
            let encoded = Instant::now();
            let view = self.scratch(aw, ah);
            let params = vello::RenderParams { base_color: Color::TRANSPARENT, width: aw, height: ah, antialiasing_method: self.aa };
            let rendered = self.renderer.render_to_texture(&self.device, &self.queue, &self.scene, &view, &params).map_err(|e| e.to_string());
            self.scene.reset();
            let copying = Instant::now();
            rendered?;
            let scratch = &self.scratch.as_ref().unwrap().0;
            let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("element images") });
            for &(index, sx, sy) in &slots {
                let target = items[index].1;
                let src = wgpu::TexelCopyTextureInfo { texture: scratch, mip_level: 0, origin: wgpu::Origin3d { x: sx, y: sy, z: 0 }, aspect: wgpu::TextureAspect::All };
                encoder.copy_texture_to_texture(src, target.as_image_copy(), wgpu::Extent3d { width: target.width(), height: target.height(), depth_or_array_layers: 1 });
            }
            self.queue.submit([encoder.finish()]);
            let e = &mut self.elements;
            e.elements += slots.len() as u64;
            e.renders += 1;
            e.scene_ns += encoded.duration_since(started).as_nanos() as u64;
            e.render_ns += copying.duration_since(encoded).as_nanos() as u64;
            e.copy_ns += copying.elapsed().as_nanos() as u64;
        }
        Ok(())
    }

    /// `scene` rendered into `target` whole (its own size clips it): straight into a target Vello can store into, else
    /// through the scratch texture and a copy.
    fn render_into(&mut self, scene: &vello::Scene, target: &wgpu::Texture) -> Result<(), String> {
        let (w, h) = (target.width(), target.height());
        let params = vello::RenderParams { base_color: Color::TRANSPARENT, width: w, height: h, antialiasing_method: self.aa };
        if target.usage().contains(wgpu::TextureUsages::STORAGE_BINDING) {
            let view = target.create_view(&wgpu::TextureViewDescriptor::default());
            self.renderer.render_to_texture(&self.device, &self.queue, scene, &view, &params).map_err(|e| e.to_string())
        } else if target.usage().contains(wgpu::TextureUsages::COPY_DST) {
            let view = self.scratch(w, h);
            self.renderer.render_to_texture(&self.device, &self.queue, scene, &view, &params).map_err(|e| e.to_string())?;
            let scratch = &self.scratch.as_ref().unwrap().0;
            let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("element image") });
            encoder.copy_texture_to_texture(scratch.as_image_copy(), target.as_image_copy(), wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 });
            self.queue.submit([encoder.finish()]);
            Ok(())
        } else {
            Err("element image into a texture with neither STORAGE_BINDING nor COPY_DST".into())
        }
    }

    /// A compositor layer's texture (blitz-paint `paint_layer`, crate::layers): the element `node`'s subtree as the
    /// document paints it, the element under `transform` (its border-box space to the target's pixels) at opacity 1,
    /// into `target` ([`TARGET_FORMAT`] with `STORAGE_BINDING`, rendered into directly, or `COPY_DST`, through the
    /// scratch texture), cleared first. CSS filters draw as in the document's paint. Styles and layout must be resolved.
    pub fn paint_layer(&mut self, doc: &blitz_dom::BaseDocument, node: blitz_dom::NodeId, scale: f32, transform: Affine, target: &wgpu::Texture) -> Result<(), String> {
        self.paint_layer_region(doc, node, scale, transform, target, None)
    }

    /// [`Self::paint_layer`] of only `region` of the target (x, y, width, height in its pixels; None: all of it): the
    /// part of a layer that changed, painted through the scratch texture and copied into place (the target needs
    /// `COPY_DST`), the rest of the target kept.
    pub fn paint_layer_region(&mut self, doc: &blitz_dom::BaseDocument, node: blitz_dom::NodeId, scale: f32, transform: Affine, target: &wgpu::Texture, region: Option<(u32, u32, u32, u32)>) -> Result<(), String> {
        let (rx, ry, w, h) = region.unwrap_or((0, 0, target.width(), target.height()));
        if rx + w > target.width() || ry + h > target.height() || w == 0 || h == 0 {
            return Err(format!("layer region {rx},{ry} {w}x{h} outside a {}x{} target", target.width(), target.height()));
        }
        let transform = Affine::translate((-f64::from(rx), -f64::from(ry))) * transform;
        if target.format() != TARGET_FORMAT {
            return Err(format!("layer into a {:?} texture (the painter writes {:?})", target.format(), TARGET_FORMAT));
        }
        let started = Instant::now();
        self.scene.reset();
        let mut jobs = Vec::new();
        {
            let mut painter = VelloScenePainter::new(&mut self.scene);
            let mut filtered = Filtered {
                inner: &mut painter,
                census: &mut self.census,
                skip: self.skip,
                pushed: Vec::new(),
                recording: Vec::new(),
                jobs: &mut jobs,
                bounds: Rect::new(0.0, 0.0, f64::from(w), f64::from(h)),
                filters: self.filters_on,
                placeholders: &mut self.placeholders,
                canvas: None,
                canvas_filtered: false,
            };
            if !self.empty {
                blitz_paint::paint_layer(&mut filtered, doc, node, f64::from(scale), transform, w, h);
            }
        }
        let encoded = Instant::now();
        if !jobs.is_empty() {
            let scopes = own_scopes(&self.device);
            let filters = self.filters.get_or_insert_with(|| FilterPasses::new(&self.device));
            filters.run(&self.device, &self.queue, &mut self.renderer, self.aa, jobs);
            report_scopes(scopes);
        }
        let scene = std::mem::take(&mut self.scene);
        let scopes = own_scopes(&self.device);
        let result = match region {
            None => self.render_into(&scene, target),
            Some(_) if !target.usage().contains(wgpu::TextureUsages::COPY_DST) => Err("a layer region into a texture without COPY_DST".to_string()),
            Some(_) => {
                let view = self.scratch(w, h);
                let params = vello::RenderParams { base_color: Color::TRANSPARENT, width: w, height: h, antialiasing_method: self.aa };
                self.renderer.render_to_texture(&self.device, &self.queue, &scene, &view, &params).map_err(|e| e.to_string()).map(|()| {
                    let scratch = &self.scratch.as_ref().unwrap().0;
                    let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("layer region") });
                    encoder.copy_texture_to_texture(
                        scratch.as_image_copy(),
                        wgpu::TexelCopyTextureInfo { texture: target, mip_level: 0, origin: wgpu::Origin3d { x: rx, y: ry, z: 0 }, aspect: wgpu::TextureAspect::All },
                        wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
                    );
                    self.queue.submit([encoder.finish()]);
                })
            }
        };
        report_scopes(scopes);
        self.scene = scene;
        self.scene.reset();
        if let Some(filters) = self.filters.as_mut() {
            filters.release(&mut self.renderer);
        }
        self.placeholders.reset();
        let l = &mut self.layers;
        l.paints += 1;
        l.renders += 1;
        l.pixels += u64::from(w) * u64::from(h);
        l.scene_ns += encoded.duration_since(started).as_nanos() as u64;
        l.render_ns += encoded.elapsed().as_nanos() as u64;
        result
    }

    /// Several layers' textures at once ([`Self::paint_layer_region`] each), as one Vello scene with each layer in its
    /// own slot of an atlas (blitz-paint `paint_layer_at`, which clips each to its slot), one render into the scratch
    /// texture and one submission of copies out to the targets, each to its region. Each render of its own pays Vello's
    /// fixed cost (its dispatches, buffers, error scopes and submit), which a frame of several layers' text changing
    /// paid once per layer. A target the copy cannot write (no COPY_DST), or a region larger than the atlas can hold,
    /// is painted alone; so are all of them with SCRIPTC_HOST_LAYERS_BATCH=0 (the A/B).
    pub fn paint_layers(&mut self, doc: &blitz_dom::BaseDocument, scale: f32, jobs: &[LayerJob<'_>]) -> Result<(), String> {
        static ALONE: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
        let all_alone = *ALONE.get_or_init(|| std::env::var("SCRIPTC_HOST_LAYERS_BATCH").as_deref() == Ok("0"));
        let mut result = Ok(());
        let region = |j: &LayerJob<'_>| j.region.unwrap_or((0, 0, j.target.width(), j.target.height()));
        for j in jobs {
            let (rx, ry, w, h) = region(j);
            if rx + w > j.target.width() || ry + h > j.target.height() || w == 0 || h == 0 {
                return Err(format!("layer region {rx},{ry} {w}x{h} outside a {}x{} target", j.target.width(), j.target.height()));
            }
            if j.target.format() != TARGET_FORMAT {
                return Err(format!("layer into a {:?} texture (the painter writes {:?})", j.target.format(), TARGET_FORMAT));
            }
        }
        let batchable = |j: &LayerJob<'_>| !all_alone && j.target.usage().contains(wgpu::TextureUsages::COPY_DST);
        // One alone is painted as before (straight into its target when it can be).
        let batched: Vec<usize> = (0..jobs.len()).filter(|&i| batchable(&jobs[i])).collect();
        let (alone, atlases) = if batched.len() < 2 {
            ((0..jobs.len()).collect(), Vec::new())
        } else {
            let (mut alone, atlases) = self.shelves(batched.iter().map(|&i| (region(&jobs[i]).2, region(&jobs[i]).3)));
            let atlases: Vec<(Vec<(usize, u32, u32)>, u32, u32)> = atlases.into_iter().map(|(slots, aw, ah)| (slots.into_iter().map(|(k, x, y)| (batched[k], x, y)).collect(), aw, ah)).collect();
            alone = alone.into_iter().map(|k| batched[k]).collect();
            alone.extend((0..jobs.len()).filter(|&i| !batchable(&jobs[i])));
            alone.sort_unstable();
            (alone, atlases)
        };
        for index in alone {
            let j = &jobs[index];
            if let Err(e) = self.paint_layer_region(doc, j.node, scale, j.transform, j.target, j.region) {
                result = Err(e);
            }
        }
        for (slots, aw, ah) in atlases {
            let started = Instant::now();
            self.scene.reset();
            let mut filter_jobs = Vec::new();
            {
                let mut painter = VelloScenePainter::new(&mut self.scene);
                let mut filtered = Filtered {
                    inner: &mut painter,
                    census: &mut self.census,
                    skip: self.skip,
                    pushed: Vec::new(),
                    recording: Vec::new(),
                    jobs: &mut filter_jobs,
                    bounds: Rect::new(0.0, 0.0, f64::from(aw), f64::from(ah)),
                    filters: self.filters_on,
                    placeholders: &mut self.placeholders,
                    canvas: None,
                    canvas_filtered: false,
                };
                if !self.empty {
                    for &(index, sx, sy) in &slots {
                        let j = &jobs[index];
                        let (rx, ry, w, h) = region(j);
                        let transform = Affine::translate((f64::from(sx) - f64::from(rx), f64::from(sy) - f64::from(ry))) * j.transform;
                        blitz_paint::paint_layer_at(&mut filtered, doc, j.node, f64::from(scale), transform, w, h, f64::from(sx), f64::from(sy));
                    }
                }
            }
            let encoded = Instant::now();
            if !filter_jobs.is_empty() {
                let scopes = own_scopes(&self.device);
                let filters = self.filters.get_or_insert_with(|| FilterPasses::new(&self.device));
                filters.run(&self.device, &self.queue, &mut self.renderer, self.aa, filter_jobs);
                report_scopes(scopes);
            }
            let scene = std::mem::take(&mut self.scene);
            let scopes = own_scopes(&self.device);
            let view = self.scratch(aw, ah);
            let params = vello::RenderParams { base_color: Color::TRANSPARENT, width: aw, height: ah, antialiasing_method: self.aa };
            let rendered = self.renderer.render_to_texture(&self.device, &self.queue, &scene, &view, &params).map_err(|e| e.to_string());
            if rendered.is_ok() {
                let scratch = &self.scratch.as_ref().unwrap().0;
                let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("layers") });
                for &(index, sx, sy) in &slots {
                    let j = &jobs[index];
                    let (rx, ry, w, h) = region(j);
                    let src = wgpu::TexelCopyTextureInfo { texture: scratch, mip_level: 0, origin: wgpu::Origin3d { x: sx, y: sy, z: 0 }, aspect: wgpu::TextureAspect::All };
                    let dst = wgpu::TexelCopyTextureInfo { texture: j.target, mip_level: 0, origin: wgpu::Origin3d { x: rx, y: ry, z: 0 }, aspect: wgpu::TextureAspect::All };
                    encoder.copy_texture_to_texture(src, dst, wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 });
                }
                self.queue.submit([encoder.finish()]);
            }
            report_scopes(scopes);
            self.scene = scene;
            self.scene.reset();
            if let Some(filters) = self.filters.as_mut() {
                filters.release(&mut self.renderer);
            }
            self.placeholders.reset();
            let l = &mut self.layers;
            l.paints += slots.len() as u64;
            l.renders += 1;
            l.pixels += slots.iter().map(|&(index, _, _)| {
                let (_, _, w, h) = region(&jobs[index]);
                u64::from(w) * u64::from(h)
            }).sum::<u64>();
            l.scene_ns += encoded.duration_since(started).as_nanos() as u64;
            l.render_ns += encoded.elapsed().as_nanos() as u64;
            if let Err(e) = rendered {
                result = Err(e);
            }
        }
        result
    }

    /// Shelf packing of `sizes` in order ([`Self::pack`]'s, by size): the items too large for an atlas, and each atlas
    /// (its slots as item, x, y; its width; its height).
    #[allow(clippy::type_complexity)]
    fn shelves(&self, sizes: impl Iterator<Item = (u32, u32)> + Clone) -> (Vec<usize>, Vec<(Vec<(usize, u32, u32)>, u32, u32)>) {
        let max = self.device.limits().max_texture_dimension_2d;
        const SHELF: u32 = 2048;
        let shelf = sizes.clone().map(|(w, _)| w).filter(|&w| w <= max).max().unwrap_or(0).max(SHELF).min(max);
        let mut atlases: Vec<(Vec<(usize, u32, u32)>, u32, u32)> = Vec::new();
        let mut alone: Vec<usize> = Vec::new();
        let (mut x, mut y, mut row) = (0u32, 0u32, 0u32);
        for (index, (w, h)) in sizes.enumerate() {
            if w > shelf || h > max || w == 0 || h == 0 {
                alone.push(index);
                continue;
            }
            if x + w > shelf {
                (x, y, row) = (0, y + row, 0);
            }
            if atlases.is_empty() || y + h > max {
                atlases.push((Vec::new(), 0, 0));
                (x, y, row) = (0, 0, 0);
            }
            let atlas = atlases.last_mut().unwrap();
            atlas.0.push((index, x, y));
            atlas.1 = atlas.1.max(x + w);
            atlas.2 = atlas.2.max(y + h);
            x += w;
            row = row.max(h);
        }
        (alone, atlases)
    }

    /// A registered texture is no longer drawn.
    pub fn unregister_texture(&mut self, image: vello::peniko::ImageData) {
        self.renderer.unregister_texture(image);
    }

    /// Resolve `doc` and repaint what changed into `target` (`width` x `height`,
    /// [`TARGET_FORMAT`] with [`TARGET_USAGE`]); `full` repaints it all (a new target).
    /// Answers the damage painted and the CPU time each stage took (the GPU's work is
    /// submitted, not waited for: `raster_ms` is Vello's encoding and submission).
    pub fn paint_damage(&mut self, doc: &mut blitz_dom::BaseDocument, target: &wgpu::Texture, scale: f32, now: f64, full: bool) -> (PaintDamage, PaintProfile) {
        self.paint_damage_over(doc, target, None, scale, now, full)
    }

    /// [`paint_damage`](Self::paint_damage) into one of two textures a host alternates (it composites one on another
    /// thread while this paints the other): a paint of regions first copies `previous` (the last paint, the same size
    /// and usage plus COPY_SRC) into `target` whole, so the regions land on the document as it last stood. A whole
    /// paint, or no damage, copies nothing.
    pub fn paint_damage_over(&mut self, doc: &mut blitz_dom::BaseDocument, target: &wgpu::Texture, previous: Option<&wgpu::Texture>, scale: f32, now: f64, full: bool) -> (PaintDamage, PaintProfile) {
        let ms = |t: Instant| t.elapsed().as_secs_f64() * 1e3;
        let t = Instant::now();
        doc.resolve(now);
        let mut profile = PaintProfile { resolve_ms: ms(t), ..Default::default() };
        let mut damage = doc.take_paint_damage();
        // BLITZ_UI_FULL_PAINT=1: every paint is whole (a check that a fault is the damage's, not the painting's).
        static FULL_PAINT: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
        if full || (*FULL_PAINT.get_or_init(|| std::env::var("BLITZ_UI_FULL_PAINT").as_deref() == Ok("1")) && !matches!(damage, PaintDamage::None)) {
            damage = PaintDamage::Full;
        }
        let (width, height) = (target.width(), target.height());
        let window = kurbo::Rect::new(0.0, 0.0, width as f64, height as f64);
        let regions: Vec<kurbo::Rect> = match &damage {
            PaintDamage::None => return (damage, profile),
            PaintDamage::Full => vec![window],
            PaintDamage::Regions(list) => merge_regions(list, window),
        };
        damage_trace(&damage, &regions, width, height);
        if let Some(previous) = previous.filter(|p| !matches!(damage, PaintDamage::Full) && p.width() == width && p.height() == height) {
            let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("ui previous paint") });
            encoder.copy_texture_to_texture(previous.as_image_copy(), target.as_image_copy(), wgpu::Extent3d { width, height, depth_or_array_layers: 1 });
            self.queue.submit([encoder.finish()]);
        }
        for region in regions {
            self.paint_region(doc, target, scale, region, &mut profile);
        }
        self.scene.reset();
        (damage, profile)
    }

    /// One region of the document painted into its place in `target`.
    fn paint_region(&mut self, doc: &mut blitz_dom::BaseDocument, target: &wgpu::Texture, scale: f32, region: Rect, profile: &mut PaintProfile) {
        let ms = |t: Instant| t.elapsed().as_secs_f64() * 1e3;
        let (width, height) = (target.width(), target.height());
        let window = Rect::new(0.0, 0.0, f64::from(width), f64::from(height));
        let (x, y, w, h) = (region.x0 as u32, region.y0 as u32, region.width() as u32, region.height() as u32);
        if w == 0 || h == 0 || x + w > width || y + h > height {
            return;
        }
        let t = Instant::now();
        self.scene.reset();
        let mut jobs = Vec::new();
        {
            let mut painter = VelloScenePainter::new(&mut self.scene);
            let mut filtered = Filtered {
                inner: &mut painter,
                census: &mut self.census,
                skip: self.skip,
                pushed: Vec::new(),
                recording: Vec::new(),
                jobs: &mut jobs,
                bounds: Rect::new(0.0, 0.0, f64::from(w), f64::from(h)),
                filters: self.filters_on,
                placeholders: &mut self.placeholders,
                canvas: None,
                canvas_filtered: false,
            };
            if !self.empty {
                paint_scene_region(&mut filtered, doc, scale as f64, region);
            }
        }
        profile.scene_ms += ms(t);
        // The filtered layers' images, rendered and filtered before the scene that draws them.
        if !jobs.is_empty() {
            let scopes = own_scopes(&self.device);
            let filters = self.filters.get_or_insert_with(|| FilterPasses::new(&self.device));
            filters.run(&self.device, &self.queue, &mut self.renderer, self.aa, jobs);
            report_scopes(scopes);
        }
        let t = Instant::now();
        let params = vello::RenderParams { base_color: vello::peniko::Color::TRANSPARENT, width: w, height: h, antialiasing_method: self.aa };
        if region == window {
            let view = target.create_view(&wgpu::TextureViewDescriptor::default());
            let scopes = own_scopes(&self.device);
            if let Err(e) = self.renderer.render_to_texture(&self.device, &self.queue, &self.scene, &view, &params) {
                eprintln!("gpu ui paint: {e}");
            }
            report_scopes(scopes);
        } else {
            let view = self.scratch(w, h);
            let scopes = own_scopes(&self.device);
            if let Err(e) = self.renderer.render_to_texture(&self.device, &self.queue, &self.scene, &view, &params) {
                eprintln!("gpu ui paint: {e}");
            }
            report_scopes(scopes);
            let scratch = &self.scratch.as_ref().unwrap().0;
            let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("ui region") });
            encoder.copy_texture_to_texture(
                scratch.as_image_copy(),
                wgpu::TexelCopyTextureInfo { texture: target, mip_level: 0, origin: wgpu::Origin3d { x, y, z: 0 }, aspect: wgpu::TextureAspect::All },
                wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
            );
            self.queue.submit([encoder.finish()]);
        }
        if let Some(filters) = self.filters.as_mut() {
            filters.release(&mut self.renderer);
        }
        self.placeholders.reset();
        profile.raster_ms += ms(t);
    }

    /// [`paint_damage`](Self::paint_damage) with `canvas` (a registered texture) left for the window to composite at
    /// `layer.place`: `target` under it and `over`, a texture like `target`, over it (crate::canvas_layer). `opaque`: the
    /// canvas hides what is under it. The document is painted whole when the canvas's place changes.
    #[allow(clippy::too_many_arguments)]
    pub fn paint_damage_around(
        &mut self,
        doc: &mut blitz_dom::BaseDocument,
        target: &wgpu::Texture,
        over: &wgpu::Texture,
        canvas: &CanvasImage,
        opaque: bool,
        layer: &mut CanvasLayer,
        scale: f32,
        now: f64,
        full: bool,
    ) -> (PaintDamage, PaintProfile) {
        let t = Instant::now();
        doc.resolve(now);
        let mut profile = PaintProfile { resolve_ms: t.elapsed().as_secs_f64() * 1e3, ..Default::default() };
        let mut damage = doc.take_paint_damage();
        if full {
            damage = PaintDamage::Full;
        }
        if matches!(damage, PaintDamage::None) {
            return (damage, profile);
        }
        let mut split = !layer.in_place() || matches!(damage, PaintDamage::Full);
        if !split && layer.retry() {
            (split, damage) = (true, PaintDamage::Full);
        }
        let window = Rect::new(0.0, 0.0, f64::from(target.width()), f64::from(target.height()));
        'whole: loop {
            let whole = matches!(damage, PaintDamage::Full);
            let regions = match &damage {
                PaintDamage::Regions(list) => merge_regions(list, window),
                _ => vec![window],
            };
            damage_trace(&damage, &regions, target.width(), target.height());
            for region in regions {
                let region = region.intersect(window);
                if region.width() < 1.0 || region.height() < 1.0 {
                    continue;
                }
                if !split {
                    self.paint_region(doc, target, scale, region, &mut profile);
                    continue;
                }
                let expected = (!whole).then_some(layer.place);
                match self.paint_region_around(doc, target, over, canvas.data.id(), opaque, expected, scale, region, &mut profile) {
                    Around::Painted(place) if whole => layer.place = place,
                    Around::Painted(_) => {}
                    Around::Moved => {
                        damage = PaintDamage::Full;
                        continue 'whole;
                    }
                    Around::Refused => {
                        layer.refuse();
                        (split, damage) = (false, PaintDamage::Full);
                        continue 'whole;
                    }
                }
            }
            return (damage, profile);
        }
    }

    /// One region of [`Self::paint_damage_around`]. `expected` is the canvas's place when the rest of the window is kept.
    #[allow(clippy::too_many_arguments)]
    fn paint_region_around(
        &mut self,
        doc: &mut blitz_dom::BaseDocument,
        target: &wgpu::Texture,
        over: &wgpu::Texture,
        canvas: u64,
        opaque: bool,
        expected: Option<Option<CanvasPlace>>,
        scale: f32,
        region: Rect,
        profile: &mut PaintProfile,
    ) -> Around {
        let started = Instant::now();
        let bounds = Rect::new(0.0, 0.0, region.width(), region.height());
        let (mut before, mut after) = (std::mem::take(&mut self.scene), std::mem::take(&mut self.over_scene));
        before.reset();
        after.reset();
        let mut jobs = Vec::new();
        let mut painter = Split::new(&mut before, &mut after, canvas, bounds);
        let mut filtered = Filtered {
            inner: &mut painter,
            census: &mut self.census,
            skip: self.skip,
            pushed: Vec::new(),
            recording: Vec::new(),
            jobs: &mut jobs,
            bounds,
            filters: self.filters_on,
            placeholders: &mut self.placeholders,
            canvas: Some(canvas),
            canvas_filtered: false,
        };
        if !self.empty {
            paint_scene_region(&mut filtered, doc, f64::from(scale), region);
        }
        let canvas_filtered = filtered.canvas_filtered;
        let (met, shapes) = painter.done();
        let met = if canvas_filtered { Met::Refused } else { met };
        let origin = region.origin().to_vec2();
        let place = match met {
            Met::Layer(p) => Some(CanvasPlace { rect: p.rect + origin, cut: p.cut + origin }),
            _ => None,
        };
        let kept = expected.map(|e| e.and_then(|p| Some(CanvasPlace { cut: shared(p.cut, region)?, ..p })));
        let outcome = match met {
            Met::Refused => Around::Refused,
            _ if kept.is_some_and(|k| k != place) => Around::Moved,
            _ => Around::Painted(place),
        };
        profile.scene_ms += started.elapsed().as_secs_f64() * 1e3;
        let started = Instant::now();
        if let Around::Painted(_) = outcome {
            if !jobs.is_empty() {
                let scopes = own_scopes(&self.device);
                let filters = self.filters.get_or_insert_with(|| FilterPasses::new(&self.device));
                filters.run(&self.device, &self.queue, &mut self.renderer, self.aa, jobs);
                report_scopes(scopes);
            }
            match met {
                Met::Layer(CanvasPlace { cut, .. }) => {
                    let mut under = vello::Scene::new();
                    if !opaque || cut != bounds {
                        under.append(&before, None);
                        if cut != bounds {
                            under.push_clip_layer(Fill::EvenOdd, Affine::IDENTITY, &around(bounds, &cut.to_path(0.1)));
                            under.append(&after, None);
                            under.pop_layer();
                        }
                    }
                    let mut top = vello::Scene::new();
                    // Outside a clip that is not a rectangle, what the canvas would cover is drawn again over it.
                    for (_, shape) in &shapes {
                        top.push_clip_layer(Fill::EvenOdd, Affine::IDENTITY, &around(cut, shape));
                        top.fill(Fill::NonZero, Affine::IDENTITY, Color::WHITE, None, &cut);
                        top.append(&before, None);
                        top.pop_layer();
                    }
                    top.append(&after, None);
                    // An opaque canvas over the whole region hides what is under it.
                    let slots = [(&top, cut, over, cut + origin), (&under, bounds, target, region)];
                    self.render_slots(if opaque && cut == bounds { &slots[..1] } else { &slots });
                }
                _ => self.render_slots(&[(&before, bounds, target, region)]),
            }
        }
        if let Some(filters) = self.filters.as_mut() {
            filters.release(&mut self.renderer);
        }
        self.placeholders.reset();
        self.scene = before;
        self.over_scene = after;
        self.scene.reset();
        self.over_scene.reset();
        profile.raster_ms += started.elapsed().as_secs_f64() * 1e3;
        outcome
    }

    /// Scenes rendered into parts of window textures: for each, the rect of it to render, the texture, and where the
    /// rect goes there. One that covers its texture is rendered straight into it; the rest share one render of the
    /// scratch texture, one below the other.
    fn render_slots(&mut self, slots: &[(&vello::Scene, Rect, &wgpu::Texture, Rect)]) {
        const MARGIN: f64 = 8.0;
        let scopes = own_scopes(&self.device);
        let aa = self.aa;
        let params = |width: u32, height: u32| vello::RenderParams { base_color: Color::TRANSPARENT, width, height, antialiasing_method: aa };
        let whole = |t: &wgpu::Texture, at: Rect| at == Rect::new(0.0, 0.0, f64::from(t.width()), f64::from(t.height()));
        let mut shared = vello::Scene::new();
        let (mut width, mut height) = (0.0f64, 0.0);
        let mut copies = Vec::new();
        for (scene, from, texture, to) in slots {
            if whole(texture, *to) {
                let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
                if let Err(e) = self.renderer.render_to_texture(&self.device, &self.queue, scene, &view, &params(texture.width(), texture.height())) {
                    eprintln!("gpu ui paint: {e}");
                }
                continue;
            }
            // With a margin: an edge along the top of a render can come out with its inside and outside swapped (Vello
            // 0.11), and a canvas's box has the page's own edges there.
            shared.push_clip_layer(Fill::NonZero, Affine::IDENTITY, &Rect::new(0.0, height, from.width() + 2.0 * MARGIN, height + from.height() + 2.0 * MARGIN));
            shared.append(scene, Some(Affine::translate((MARGIN - from.x0, height + MARGIN - from.y0))));
            shared.pop_layer();
            copies.push(((height + MARGIN) as u32, *texture, *to));
            width = width.max(from.width() + 2.0 * MARGIN);
            height += from.height() + 2.0 * MARGIN;
        }
        if !copies.is_empty() {
            let (w, h) = (width as u32, height as u32);
            let view = self.scratch(w, h);
            if let Err(e) = self.renderer.render_to_texture(&self.device, &self.queue, &shared, &view, &params(w, h)) {
                eprintln!("gpu ui paint: {e}");
            }
            let scratch = &self.scratch.as_ref().unwrap().0;
            let mut encoder = self.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("ui regions") });
            for (y, texture, to) in copies {
                encoder.copy_texture_to_texture(
                    wgpu::TexelCopyTextureInfo { texture: scratch, mip_level: 0, origin: wgpu::Origin3d { x: MARGIN as u32, y, z: 0 }, aspect: wgpu::TextureAspect::All },
                    wgpu::TexelCopyTextureInfo { texture, mip_level: 0, origin: wgpu::Origin3d { x: to.x0 as u32, y: to.y0 as u32, z: 0 }, aspect: wgpu::TextureAspect::All },
                    wgpu::Extent3d { width: to.width() as u32, height: to.height() as u32, depth_or_array_layers: 1 },
                );
            }
            self.queue.submit([encoder.finish()]);
        }
        report_scopes(scopes);
    }

    /// The scratch texture's view, grown to at least `w` x `h`.
    fn scratch(&mut self, w: u32, h: u32) -> wgpu::TextureView {
        let fits = self.scratch.as_ref().is_some_and(|(t, _)| t.width() >= w && t.height() >= h);
        if !fits {
            let (cw, ch) = self.scratch.as_ref().map_or((0, 0), |(t, _)| (t.width(), t.height()));
            let texture = self.device.create_texture(&wgpu::TextureDescriptor {
                label: Some("ui region scratch"),
                size: wgpu::Extent3d { width: w.max(cw), height: h.max(ch), depth_or_array_layers: 1 },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: TARGET_FORMAT,
                usage: wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::COPY_SRC,
                view_formats: &[],
            });
            let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
            self.scratch = Some((texture, view));
        }
        self.scratch.as_ref().unwrap().1.clone()
    }
}

/// What became of a region painted around a canvas ([`GpuUiPainter::paint_region_around`]).
enum Around {
    /// Painted, with the canvas's place in the window (cut to the region).
    Painted(Option<CanvasPlace>),
    /// Not painted: the canvas is not where the kept part of the window has it.
    Moved,
    /// Not painted: the canvas has to be painted in place.
    Refused,
}

/// The area two rects share, if any.
fn shared(a: Rect, b: Rect) -> Option<Rect> {
    let r = a.intersect(b);
    (r.width() >= 1.0 && r.height() >= 1.0).then_some(r)
}

/// The regions a paint renders: several small ones become their bounding box, painted once. Each region is a Vello
/// render of its own (the scene re-encoded from the document, its own dispatches and submit) plus a copy, so an animated
/// scene's 4-6 scattered regions a frame (floating labels, a dial, a readout) cost more than the one box around them while
/// that box stays under half the window. BLITZ_UI_MERGE=0 paints each region (an A/B in one binary).
fn merge_regions(list: &[kurbo::Rect], window: kurbo::Rect) -> Vec<kurbo::Rect> {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    if list.len() < 2 || !*ON.get_or_init(|| std::env::var("BLITZ_UI_MERGE").as_deref() != Ok("0")) {
        return list.to_vec();
    }
    let bounds = list[1..].iter().fold(list[0], |a, r| a.union(*r)).intersect(window);
    if bounds.area() * 2.0 < window.area() {
        vec![bounds]
    } else {
        list.to_vec()
    }
}

/// Error scopes of the painter's own around a Vello render: the device is the page's too, and a scope the page has open
/// (gpu-stream's pushErrorScope) would otherwise take the painter's errors, and the page see errors it did not make.
fn own_scopes(device: &wgpu::Device) -> Vec<wgpu::ErrorScopeGuard> {
    [wgpu::ErrorFilter::Validation, wgpu::ErrorFilter::OutOfMemory, wgpu::ErrorFilter::Internal].iter().map(|f| device.push_error_scope(*f)).collect()
}

/// The painter's scopes popped, innermost first; each new error printed once (a broken painter fails every frame alike).
fn report_scopes(scopes: Vec<wgpu::ErrorScopeGuard>) {
    static SEEN: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());
    for scope in scopes.into_iter().rev() {
        if let Some(e) = pollster::block_on(scope.pop()) {
            let text = e.to_string();
            let mut seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
            if !seen.contains(&text) && seen.len() < 16 {
                eprintln!("gpu ui paint: {text}");
                seen.push(text);
            }
        }
    }
}

/// BLITZ_UI_DAMAGE=1: every two seconds, what the paints since covered: how many were whole-window and how many
/// regions, the pixels painted per paint as a share of the window, and the largest regions (x, y, w x h).
fn damage_trace(damage: &PaintDamage, regions: &[kurbo::Rect], width: u32, height: u32) {
    struct Stats {
        since: Instant,
        paints: u32,
        full: u32,
        regions: u32,
        pixels: f64,
        largest: Vec<(f64, kurbo::Rect)>,
    }
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    static STATS: std::sync::Mutex<Option<Stats>> = std::sync::Mutex::new(None);
    if !*ON.get_or_init(|| std::env::var("BLITZ_UI_DAMAGE").as_deref() == Ok("1")) {
        return;
    }
    let mut guard = STATS.lock().unwrap_or_else(|e| e.into_inner());
    let st = guard.get_or_insert_with(|| Stats { since: Instant::now(), paints: 0, full: 0, regions: 0, pixels: 0.0, largest: Vec::new() });
    st.paints += 1;
    if matches!(damage, PaintDamage::Full) {
        st.full += 1;
    } else {
        st.regions += regions.len() as u32;
    }
    for r in regions {
        let area = r.width() * r.height();
        st.pixels += area;
        st.largest.push((area, *r));
    }
    st.largest.sort_by(|a, b| b.0.total_cmp(&a.0));
    st.largest.dedup_by(|a, b| a.1 == b.1);
    st.largest.truncate(4);
    if st.since.elapsed().as_secs_f64() < 2.0 {
        return;
    }
    let window = f64::from(width) * f64::from(height);
    let largest: Vec<String> = st.largest.iter().map(|(_, r)| format!("{:.0},{:.0} {:.0}x{:.0}", r.x0, r.y0, r.width(), r.height())).collect();
    eprintln!(
        "ui damage: {} paints ({} whole, {} regions): {:.0}% of the window per paint; largest {}",
        st.paints,
        st.full,
        st.regions,
        100.0 * st.pixels / window / f64::from(st.paints),
        largest.join(" | ")
    );
    *guard = None;
}

/// Where a window may composite a canvas's image itself ([`canvas_layer_placement`]): the image's pixels land 1:1 on
/// this rect of whole device pixels.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CanvasPlacement {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

/// Whether the document's paint of `image` (a canvas's registered texture, blitz-paint `set_canvas_image`) could be left
/// out of the document and composited over it instead, with every pixel as the document would paint it. Answers the
/// rect when all of these hold, from the paint the document makes now (recorded, not drawn):
/// - the image is drawn once, unrotated and unscaled (1:1), at whole device pixels, inside `width` x `height`;
/// - every layer around it is plain (opacity 1, normal blending, no filter), and every clip around it is a rectangle
///   that holds the whole image;
/// - nothing drawn after it (fills, strokes, text, shadows, layers that filter what is under them) touches its rect;
///   anything whose bounds cannot be told counts as touching.
///
/// Otherwise None: the document paints the image in place, as before. `doc` must be resolved.
pub fn canvas_layer_placement(doc: &mut blitz_dom::BaseDocument, scale: f64, width: u32, height: u32, image: &vello::peniko::ImageData) -> Option<CanvasPlacement> {
    use anyrender::recording::RenderCommand;
    let mut scene = anyrender::Scene::new();
    blitz_paint::paint_scene(&mut scene, doc, scale, width, height, 0, 0);
    let id = image.data.id();
    // The layers open at each point: whether each is plain, and its clip as a device rect (None: not a rectangle).
    let mut open: Vec<(bool, Option<Rect>)> = Vec::new();
    let mut placed: Option<Rect> = None;
    for command in &scene.commands {
        let drawn = match command {
            RenderCommand::PushLayer(l) => {
                let plain = l.alpha == 1.0 && l.blend == BlendMode::default() && l.filter.is_none() && l.backdrop_filter.is_none();
                if placed.is_none() {
                    open.push((plain, crate::layers::device_rect(&l.clip, l.transform)));
                    continue;
                }
                // After the image: a layer that filters what is under it, or composes other than over, changes pixels
                // in its clip (its own fills count below as well).
                if plain { continue }
                Some(l.transform.transform_rect_bbox(l.clip.bounding_box()))
            }
            RenderCommand::PushClipLayer(c) => {
                if placed.is_none() {
                    open.push((true, crate::layers::device_rect(&c.clip, c.transform)));
                }
                continue;
            }
            RenderCommand::PopLayer => {
                if placed.is_none() {
                    open.pop();
                }
                continue;
            }
            RenderCommand::Fill(f) => {
                let is_image = matches!(&f.brush, Paint::Image(b) if b.image.data.id() == id);
                if is_image {
                    if placed.is_some() {
                        return None; // drawn twice
                    }
                    let t = f.transform.as_coeffs();
                    let rect = f.shape.bounding_box();
                    // 1:1 and unrotated: image pixels are device pixels.
                    if t[0] != 1.0 || t[1] != 0.0 || t[2] != 0.0 || t[3] != 1.0 || rect.x0 != 0.0 || rect.y0 != 0.0 {
                        return None;
                    }
                    if rect.width() != f64::from(image.width) || rect.height() != f64::from(image.height) {
                        return None;
                    }
                    let at = Rect::new(t[4], t[5], t[4] + rect.width(), t[5] + rect.height());
                    if at.x0.fract() != 0.0 || at.y0.fract() != 0.0 || at.x0 < 0.0 || at.y0 < 0.0 || at.x1 > f64::from(width) || at.y1 > f64::from(height) {
                        return None;
                    }
                    // Every open layer plain, every clip a rectangle holding the whole image.
                    if !open.iter().all(|(plain, clip)| *plain && clip.is_some_and(|c| c.contains_rect(at))) {
                        return None;
                    }
                    placed = Some(at);
                    continue;
                }
                if placed.is_none() {
                    continue;
                }
                Some(f.transform.transform_rect_bbox(f.shape.bounding_box()))
            }
            RenderCommand::Stroke(s) => {
                if placed.is_none() {
                    continue;
                }
                // A miter join's tip reaches miter_limit x width / 2 past its vertex (SVG's default limit is 4); caps
                // and round or bevel joins stay within width / 2.
                let reach = match s.style.join {
                    kurbo::Join::Miter => s.style.width * (s.style.miter_limit / 2.0).max(1.0),
                    _ => s.style.width,
                };
                Some(s.transform.transform_rect_bbox(s.shape.bounding_box().inflate(reach, reach)))
            }
            RenderCommand::GlyphRun(g) => {
                if placed.is_none() {
                    continue;
                }
                // Each glyph within twice the font size of its origin, in every direction (a generous bound: an
                // outline reaching farther counts as touching only when this box already does).
                let (mut x0, mut y0, mut x1, mut y1) = (f64::MAX, f64::MAX, f64::MIN, f64::MIN);
                for glyph in &g.glyphs {
                    x0 = x0.min(f64::from(glyph.x));
                    y0 = y0.min(f64::from(glyph.y));
                    x1 = x1.max(f64::from(glyph.x));
                    y1 = y1.max(f64::from(glyph.y));
                }
                if g.glyphs.is_empty() {
                    continue;
                }
                let reach = f64::from(g.font_size) * 2.0 + g.embolden.x.abs().max(g.embolden.y.abs());
                let local = Rect::new(x0, y0, x1, y1).inflate(reach, reach);
                let local = match g.glyph_transform {
                    // A synthetic slant (the only glyph transform blitz-paint sets) reaches no farther than this box
                    // grown by its own size again.
                    Some(_) => local.inflate(local.width().max(local.height()), local.width().max(local.height())),
                    None => local,
                };
                Some(g.transform.transform_rect_bbox(local))
            }
            RenderCommand::BoxShadow(b) => {
                if placed.is_none() {
                    continue;
                }
                let reach = b.radius + b.std_dev * 3.0;
                Some(b.transform.transform_rect_bbox(b.rect.inflate(reach, reach)))
            }
        };
        if let (Some(at), Some(bounds)) = (placed, drawn) {
            let over = at.intersect(bounds);
            if over.width() > 0.0 && over.height() > 0.0 {
                return None;
            }
        }
    }
    let at = placed?;
    Some(CanvasPlacement { x: at.x0 as u32, y: at.y0 as u32, width: at.width() as u32, height: at.height() as u32 })
}
