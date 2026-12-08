//! Compositor layers: elements a host draws from textures of their own and composites over the document with each
//! element's transform and opacity, so a moving or fading element repaints nothing (blitz-dom
//! `compositor_layer_candidates`, `set_compositor_layers`, `take_layer_damage`; blitz-paint `set_layer_paint`,
//! `paint_layer`).
//!
//! A layer changes no pixel: the host composites one only where the document's own paint of it would come out the same.
//! [`probe_layers`] records where each candidate would paint in the document, under which layers and clips, and what
//! the document paints after it; the host composites a candidate when every layer around it is a plain clip of a
//! rectangle and nothing the document paints after it touches where it is ([`LayerProbe::overlaps`]), and paints the
//! rest in place.

use std::collections::HashMap;
use std::sync::Arc;

use anyrender::{Filter, NormalizedCoord, Paint, PaintRef, PaintScene, RenderContext};
use blitz_dom::{BaseDocument, NodeId};
use blitz_paint::LayerPaint;
use kurbo::{Affine, Rect, Shape, Stroke};
use peniko::{BlendMode, Blob, Color, Fill, FontData, ImageAlphaType, ImageData, ImageFormat, StyleRef};

/// A candidate layer as the document's paint reached it ([`probe_layers`]).
#[derive(Clone, Debug)]
pub struct LayerHit {
    pub node: NodeId,
    /// The transform the document paints the element's parent content under (blitz-paint's parent transform): the
    /// element's own is this, then its offset (its layout location, device px), then its transform.
    pub parent: Affine,
    /// How many of the probe's draws come before it: `draws[index..]` paint over it.
    pub index: usize,
    /// The window rect (device px) the layers around it clip it to: the intersection of their rectangles.
    pub clip: Rect,
    /// Every layer around it is a plain clip (opacity 1, normal blending, no filter) of a rectangle not rotated: its
    /// texture composited inside `clip` is then its paint.
    pub plain: bool,
}

/// Where the candidates would paint in the document, and the bounds of everything else the document paints, in paint
/// order.
#[derive(Clone, Debug, Default)]
pub struct LayerProbe {
    pub hits: Vec<LayerHit>,
    /// Each draw's window bounds (device px), cut to the clips around it; a layer that changes what is under it (a
    /// blend, a backdrop filter) counts its clip.
    pub draws: Vec<Rect>,
}

impl LayerProbe {
    /// Whether anything the document paints after `hit` touches `rect` (window px): a texture composited there would
    /// cover it.
    pub fn overlaps(&self, hit: &LayerHit, rect: Rect) -> bool {
        self.draws[hit.index.min(self.draws.len())..].iter().any(|d| overlap(*d, rect))
    }
}

/// Whether two rects share area.
pub fn overlap(a: Rect, b: Rect) -> bool {
    let i = a.intersect(b);
    i.width() > 0.0 && i.height() > 0.0
}

/// The document's paint (`width` x `height` device px at `scale`) with each of `candidates` (element, its bounds in
/// its border-box space: blitz-dom `LayerDamage::bounds`) marked in its place instead of painted, recorded as bounds:
/// where each would paint and what is painted after it. The document must be resolved. Leaves blitz-paint's layer
/// marks unset: the host sets the ones it composites afterwards.
pub fn probe_layers(doc: &mut BaseDocument, scale: f64, width: u32, height: u32, candidates: &[(NodeId, Rect)]) -> LayerProbe {
    let mut marks = HashMap::new();
    let mut sentinels = HashMap::new();
    for &(node, bounds) in candidates {
        let blob = Blob::new(Arc::new([0u8, 0, 0, 0]));
        sentinels.insert(blob.id(), node);
        let sentinel = ImageData { data: blob, format: ImageFormat::Rgba8, alpha_type: ImageAlphaType::Alpha, width: 1, height: 1 };
        marks.insert(node, LayerPaint::Mark { sentinel, bounds });
    }
    blitz_paint::set_layer_paint(Some(marks));
    let window = Rect::new(0.0, 0.0, f64::from(width), f64::from(height));
    let mut probe = Probe { open: Vec::new(), clip: window, window, sentinels, out: LayerProbe::default() };
    blitz_paint::paint_scene(&mut probe, doc, scale, width, height, 0, 0);
    blitz_paint::set_layer_paint(None);
    probe.out
}

/// A layer open in the probe's paint.
struct Open {
    /// The clip before it (restored at its pop).
    outer: Rect,
    /// A plain clip of an unrotated rectangle.
    plain: bool,
    /// Its clip as a window rect, when it is one.
    rect: Option<Rect>,
    /// It filters what is drawn in it.
    filtered: bool,
}

struct Probe {
    open: Vec<Open>,
    /// The window rect every open layer's clip lies within (their bounds intersected).
    clip: Rect,
    window: Rect,
    sentinels: HashMap<u64, NodeId>,
    out: LayerProbe,
}

impl Probe {
    fn push(&mut self, plain: bool, filtered: bool, transform: Affine, clip: &impl Shape) {
        let path = clip.to_path(0.1);
        let rect = device_rect(&path, transform);
        let bounds = rect.unwrap_or_else(|| transform.transform_rect_bbox(path.bounding_box()));
        self.open.push(Open { outer: self.clip, plain: plain && rect.is_some(), rect, filtered });
        self.clip = self.clip.intersect(bounds);
    }

    fn draw(&mut self, bounds: Rect) {
        let cut = bounds.intersect(self.clip);
        if cut.width() > 0.0 && cut.height() > 0.0 {
            self.out.draws.push(cut);
        }
    }
}

impl RenderContext for Probe {}

impl PaintScene for Probe {
    fn reset(&mut self) {}

    fn push_layer(&mut self, _fill: Fill, blend: impl Into<BlendMode>, alpha: f32, transform: Affine, clip: &impl Shape, filter: Option<Arc<Filter>>, backdrop_filter: Option<Arc<Filter>>) {
        let blend = blend.into();
        let plain = alpha >= 1.0 && blend == BlendMode::default() && filter.is_none() && backdrop_filter.is_none();
        // A layer that composes with what is under it otherwise than over (a blend, a clear) or filters it changes
        // those pixels in its clip, whatever it draws.
        if blend != BlendMode::default() || backdrop_filter.is_some() {
            let bounds = transform.transform_rect_bbox(clip.bounding_box());
            self.draw(bounds);
        }
        self.push(plain, filter.is_some(), transform, clip);
    }

    fn push_clip_layer(&mut self, _fill: Fill, transform: Affine, clip: &impl Shape) {
        self.push(true, false, transform, clip);
    }

    fn pop_layer(&mut self) {
        if let Some(open) = self.open.pop() {
            self.clip = open.outer;
        }
    }

    fn stroke<'a>(&mut self, style: &Stroke, transform: Affine, _brush: impl Into<PaintRef<'a>>, _brush_transform: Option<Affine>, shape: &impl Shape) {
        // A miter join's tip reaches miter_limit x width / 2 past its vertex; caps and other joins width / 2.
        let reach = match style.join {
            kurbo::Join::Miter => style.width * (style.miter_limit / 2.0).max(1.0),
            _ => style.width,
        };
        self.draw(transform.transform_rect_bbox(shape.bounding_box().inflate(reach, reach)));
    }

    fn fill<'a>(&mut self, _style: Fill, transform: Affine, brush: impl Into<PaintRef<'a>>, brush_transform: Option<Affine>, shape: &impl Shape) {
        let brush = brush.into();
        if let Paint::Image(image) = &brush
            && let Some(&node) = self.sentinels.get(&image.image.data.id())
        {
            let plain = self.open.iter().all(|o| o.plain);
            let clip = self.open.iter().filter_map(|o| o.rect).fold(self.window, |c, r| c.intersect(r));
            let index = self.out.draws.len();
            self.out.hits.push(LayerHit { node, parent: brush_transform.unwrap_or(transform), index, clip, plain });
            return;
        }
        self.draw(transform.transform_rect_bbox(shape.bounding_box()));
    }

    fn draw_glyphs<'a, 's: 'a>(
        &'s mut self,
        font: &'a FontData,
        font_size: f32,
        _hint: bool,
        normalized_coords: &'a [NormalizedCoord],
        embolden: kurbo::Vec2,
        style: impl Into<StyleRef<'a>>,
        _brush: impl Into<PaintRef<'a>>,
        _brush_alpha: f32,
        transform: Affine,
        glyph_transform: Option<Affine>,
        glyphs: impl Iterator<Item = anyrender::Glyph> + Clone,
    ) {
        // Plainly filled, upright outlines: the glyphs' own ink, so a label beside a layer is not over it. Under a filter
        // (it may spread them), stroked, slanted or without outlines: the generous bound below.
        if glyph_transform.is_none()
            && matches!(style.into(), StyleRef::Fill(_))
            && self.open.iter().all(|o| !o.filtered)
            && let Some(ink) = blitz_dom::glyph_run_ink(font.data.as_ref(), font.index, font_size, normalized_coords, glyphs.clone().map(|g| (g.id, g.x, g.y)))
        {
            self.draw(transform.transform_rect_bbox(ink.inflate(embolden.x.abs(), embolden.y.abs())));
            return;
        }
        // Each glyph within twice the font size of its origin, every way (generous, as gpu_paint's canvas placement).
        let (mut x0, mut y0, mut x1, mut y1) = (f64::MAX, f64::MAX, f64::MIN, f64::MIN);
        let mut any = false;
        for glyph in glyphs {
            any = true;
            x0 = x0.min(f64::from(glyph.x));
            y0 = y0.min(f64::from(glyph.y));
            x1 = x1.max(f64::from(glyph.x));
            y1 = y1.max(f64::from(glyph.y));
        }
        if !any {
            return;
        }
        let reach = f64::from(font_size) * 2.0 + embolden.x.abs().max(embolden.y.abs());
        let local = Rect::new(x0, y0, x1, y1).inflate(reach, reach);
        let local = match glyph_transform {
            Some(_) => local.inflate(local.width().max(local.height()), local.width().max(local.height())),
            None => local,
        };
        self.draw(transform.transform_rect_bbox(local));
    }

    fn draw_box_shadow(&mut self, transform: Affine, rect: Rect, _brush: Color, radius: f64, std_dev: f64) {
        let reach = radius + std_dev * 3.0;
        self.draw(transform.transform_rect_bbox(rect.inflate(reach, reach)));
    }
}

/// A clip path under `transform` as a device rect, when it is one: an axis-aligned rectangle under a transform that
/// neither rotates nor skews. None for any other shape.
pub(crate) fn device_rect(path: &kurbo::BezPath, transform: Affine) -> Option<Rect> {
    use kurbo::PathEl;
    let t = transform.as_coeffs();
    if t[1] != 0.0 || t[2] != 0.0 {
        return None;
    }
    let mut points = Vec::with_capacity(5);
    for el in path.elements() {
        match el {
            PathEl::MoveTo(p) | PathEl::LineTo(p) => points.push(*p),
            PathEl::ClosePath => {}
            _ => return None,
        }
    }
    if points.len() > 1 && points.first() == points.last() {
        points.pop();
    }
    if points.len() != 4 {
        return None;
    }
    // Consecutive corners differ along one axis only.
    for i in 0..4 {
        let (a, b) = (points[i], points[(i + 1) % 4]);
        if a.x != b.x && a.y != b.y {
            return None;
        }
    }
    Some(transform.transform_rect_bbox(path.bounding_box()))
}
