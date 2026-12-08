//! A canvas the window composites between two paints of the document, so a new frame of it repaints nothing.
//!
//! The document's paint is split where it draws the canvas's image. What it paints before goes to the document's texture,
//! what it paints after goes to a second texture, and the window draws the document, the canvas and the second texture
//! in that order. HTML over the canvas (toolbars, menus) keeps its place.
//!
//! The second texture counts only inside the canvas's visible rect ([`CanvasPlace::cut`]); outside it the document's
//! texture holds everything. A region that misses the canvas is painted as if there were no split.
//!
//! The canvas is painted in place, as without a layer, where a split would change the picture: under an opacity, a
//! blend, a filter or a mask, rotated, or with something over it that blends with what is below.

use std::sync::Arc;

use anyrender::{Filter, NormalizedCoord, Paint, PaintRef, PaintScene, RenderContext};
use anyrender_vello::VelloScenePainter;
use kurbo::{Affine, BezPath, Rect, Shape, Stroke};
use vello::peniko::{BlendMode, Color, Fill, FontData, StyleRef};

use crate::layers::device_rect;

/// Where the window composites the canvas, in whole device pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CanvasPlace {
    /// The box the whole drawing buffer is stretched to. Parts may lie outside the window.
    pub rect: Rect,
    /// What shows of it: the box inside the window and the rectangles that clip it.
    pub cut: Rect,
}

/// The longest side of a canvas's box the window draws (device px): a viewport's is limited.
const MAX_SIDE: f64 = 8192.0;
/// How many paints a canvas stays painted in place before a split is tried again.
const IN_PLACE_PAINTS: u32 = 60;

/// The split between two paints of one canvas. A new canvas starts a new one.
#[derive(Clone, Copy, Debug, Default)]
pub struct CanvasLayer {
    /// None: the window composites nothing, because the canvas is not on the screen or the document paints it.
    pub place: Option<CanvasPlace>,
    in_place: u32,
}

impl CanvasLayer {
    /// The document paints the canvas in place, so a new frame of it must repaint its box.
    pub fn in_place(&self) -> bool {
        self.in_place > 0
    }

    pub(crate) fn refuse(&mut self) {
        *self = CanvasLayer { place: None, in_place: IN_PLACE_PAINTS };
    }

    /// One paint in place. Whether a split is due another try.
    pub(crate) fn retry(&mut self) -> bool {
        self.in_place = self.in_place.saturating_sub(1);
        self.in_place == 0
    }
}

/// What a region's paint did with the canvas.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Met {
    /// It was not drawn, or nothing of it shows in the region.
    Nothing,
    /// The paint was split there; the place is in the region's own pixels and cut to it.
    Layer(CanvasPlace),
    /// The canvas has to be painted in place.
    Refused,
}

struct Open {
    fill: Fill,
    /// None: a clip.
    blend: Option<(BlendMode, f32)>,
    transform: Affine,
    clip: BezPath,
    /// Opacity 1, normal blending, no filter.
    plain: bool,
}

/// A painter that sends what comes after the canvas's image to a second scene.
pub(crate) struct Split<'s> {
    under: VelloScenePainter<'static, 's>,
    over: VelloScenePainter<'static, 's>,
    canvas: u64,
    /// The region painted, in its own pixels.
    bounds: Rect,
    open: Vec<Open>,
    /// Since the split: the fewest layers open at any time. Those were open at the canvas, so their content below it is
    /// in the other scene.
    floor: usize,
    /// Clips around the canvas that are not rectangles.
    shapes: Vec<(Fill, BezPath)>,
    pub met: Met,
}

impl<'s> Split<'s> {
    pub fn new(under: &'s mut vello::Scene, over: &'s mut vello::Scene, canvas: u64, bounds: Rect) -> Split<'s> {
        Split { under: VelloScenePainter::new(under), over: VelloScenePainter::new(over), canvas, bounds, open: Vec::new(), floor: 0, shapes: Vec::new(), met: Met::Nothing }
    }

    /// The canvas's clips that are not rectangles, once the paint is done.
    pub fn done(self) -> (Met, Vec<(Fill, BezPath)>) {
        (self.met, self.shapes)
    }

    fn split(&self) -> bool {
        matches!(self.met, Met::Layer(_))
    }

    /// The canvas's image is drawn here. False: paint it as any other image.
    fn meet(&mut self, transform: Affine, image: Rect) -> bool {
        let t = transform.as_coeffs();
        if self.met != Met::Nothing || t[1] != 0.0 || t[2] != 0.0 || t[0] <= 0.0 || t[3] <= 0.0 || self.open.iter().any(|o| !o.plain) {
            self.met = Met::Refused;
            return false;
        }
        // Edges round to whole pixels, as Chromium snaps a canvas's box.
        let rect = snap(transform.transform_rect_bbox(image));
        if rect.width() > MAX_SIDE || rect.height() > MAX_SIDE {
            self.met = Met::Refused;
            return false;
        }
        let mut cut = rect.intersect(self.bounds);
        let mut shapes = Vec::new();
        for o in &self.open {
            match device_rect(&o.clip, o.transform) {
                Some(r) => cut = cut.intersect(snap(r)),
                None => {
                    cut = cut.intersect(o.transform.transform_rect_bbox(o.clip.bounding_box()).expand());
                    shapes.push((o.fill, o.transform * o.clip.clone()));
                }
            }
        }
        if cut.width() < 1.0 || cut.height() < 1.0 {
            return true;
        }
        for _ in &self.open {
            self.under.pop_layer();
        }
        for o in &self.open {
            match o.blend {
                Some((blend, alpha)) => self.over.push_layer(o.fill, blend, alpha, o.transform, &o.clip, None, None),
                None => self.over.push_clip_layer(o.fill, o.transform, &o.clip),
            }
        }
        self.floor = self.open.len();
        self.shapes = shapes;
        self.met = Met::Layer(CanvasPlace { rect, cut });
        true
    }
}

macro_rules! target {
    ($self:ident) => {
        if $self.split() { &mut $self.over } else { &mut $self.under }
    };
}

impl RenderContext for Split<'_> {}

impl PaintScene for Split<'_> {
    fn reset(&mut self) {
        self.under.reset();
        self.over.reset();
    }

    fn push_layer(&mut self, fill: Fill, blend: impl Into<BlendMode>, alpha: f32, transform: Affine, clip: &impl Shape, filter: Option<Arc<Filter>>, backdrop_filter: Option<Arc<Filter>>) {
        let blend = blend.into();
        let normal = blend == BlendMode::default() && backdrop_filter.is_none();
        // It blends with the canvas, or with what the other scene holds.
        if self.split() && !normal && self.open.len() <= self.floor {
            self.met = Met::Refused;
        }
        self.open.push(Open { fill, blend: Some((blend, alpha)), transform, clip: clip.to_path(0.1), plain: normal && alpha >= 1.0 && filter.is_none() });
        target!(self).push_layer(fill, blend, alpha, transform, clip, filter, backdrop_filter);
    }

    fn push_clip_layer(&mut self, fill: Fill, transform: Affine, clip: &impl Shape) {
        self.open.push(Open { fill, blend: None, transform, clip: clip.to_path(0.1), plain: true });
        target!(self).push_clip_layer(fill, transform, clip);
    }

    fn pop_layer(&mut self) {
        self.open.pop();
        self.floor = self.floor.min(self.open.len());
        target!(self).pop_layer();
    }

    fn stroke<'a>(&mut self, style: &Stroke, transform: Affine, brush: impl Into<PaintRef<'a>>, brush_transform: Option<Affine>, shape: &impl Shape) {
        target!(self).stroke(style, transform, brush, brush_transform, shape);
    }

    fn fill<'a>(&mut self, style: Fill, transform: Affine, brush: impl Into<PaintRef<'a>>, brush_transform: Option<Affine>, shape: &impl Shape) {
        let brush = brush.into();
        if matches!(&brush, Paint::Image(i) if i.image.data.id() == self.canvas) && self.meet(transform, shape.bounding_box()) {
            return;
        }
        target!(self).fill(style, transform, brush, brush_transform, shape);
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
        target!(self).draw_glyphs(font, font_size, hint, normalized_coords, embolden, style, brush, brush_alpha, transform, glyph_transform, glyphs);
    }

    fn draw_box_shadow(&mut self, transform: Affine, rect: Rect, brush: Color, radius: f64, std_dev: f64) {
        target!(self).draw_box_shadow(transform, rect, brush, radius, std_dev);
    }
}

/// `r` with its edges on the nearest whole pixels, halves up: the same wherever the region's origin is.
fn snap(r: Rect) -> Rect {
    let at = |v: f64| (v + 0.5).floor();
    Rect::new(at(r.x0), at(r.y0), at(r.x1), at(r.y1))
}

/// `area` less `hole`, as a clip (even-odd).
pub(crate) fn around(area: Rect, hole: &BezPath) -> BezPath {
    let mut path = area.to_path(0.1);
    path.extend(hole.elements().iter().copied());
    path
}
