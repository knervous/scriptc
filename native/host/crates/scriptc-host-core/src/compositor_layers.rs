//! Retained compositor layers in the window (on by default; SCRIPTC_HOST_LAYERS=0 is the A/B). An element Chrome
//! would promote (`will-change: transform` or `opacity`, a running CSS animation or transition of either: blitz-dom
//! `compositor_layer_candidates`) is painted into a texture of its own (blitz-ui `GpuUiPainter::paint_layer`) and left
//! out of the document's paint (blitz-paint `set_layer_paint`); the window composites the document, then each layer in
//! paint order with the element's transform and opacity. A change of only the element's transform or opacity then
//! repaints nothing: the next composite moves or fades the texture. A change inside it repaints only its texture.
//!
//! Layers change no pixel. A candidate is composited only where the document's own paint of it would come out the same
//! (blitz-ui `probe_layers`): every layer around it a plain clip of an unrotated rectangle (applied as a clip in the
//! composite), nothing the document paints after it touching where it is now, its opacity 1 or its paint at opacity 1
//! the same as a texture faded (blitz-dom `LayerDamage::opacity_safe`), and a texture of it within the device's size.
//! Otherwise the document paints it in place, as without layers; the window damages the document where a candidate
//! goes from one to the other, and where an in-place candidate changed (its elements damage the layer, not the
//! document: blitz-dom `take_layer_damage`).
//!
//! The texture is the element as the document would paint it on the window at the transform of its raster: its pixels
//! are the window's own then, so a still layer composites 1:1 at whole device pixels. While the transform moves by a
//! translation alone, the texture is drawn snapped to whole device pixels (sharp, at most half a pixel off;
//! SCRIPTC_HOST_LAYERS_FILTER=1 resamples it instead); a scale or rotation in motion is resampled (bilinear). Once the
//! transform has held for a frame at other than a whole-pixel move of the raster's, the texture is painted again at it
//! (as Chrome's raster scale settles): every settled frame is the document's own pixels within 1.
//! Hit testing stays Blitz's: the composite reads the same resolved layout and transforms the hit test does.
//!
//! SCRIPTC_HOST_TRACE=1 prints, per frame with layers, how many are composited, their textures' memory, the textures
//! painted and the composite's encoding time.

use std::cell::RefCell;
use std::collections::HashMap;

use blitz_dom::{BaseDocument, LayerDamage, NodeId, PaintDamage};
use blitz_ui::layers::{LayerProbe, overlap, probe_layers};
use gpu_stream_wgpu::wgpu;
use kurbo::{Affine, Rect};

/// SCRIPTC_HOST_LAYERS: `0` paints every element in the document (the A/B); anything else, or unset, composites layers.
pub fn enabled() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var("SCRIPTC_HOST_LAYERS").as_deref() != Ok("0"))
}

/// The largest texture side a layer takes; a larger one is painted in place.
const MAX_SIDE: f64 = 8192.0;

/// A layer's texture: the element painted at `raster` (its border-box space to the window, device px) less the whole
/// pixels `origin`: texture pixel (u, v) is window pixel (u + origin.0, v + origin.1) at that transform.
struct Texture {
    texture: wgpu::Texture,
    raster: Affine,
    origin: (f64, f64),
    version: u64,
    /// The window rect (device px, whole pixels) the texture holds at `raster`: the element's bounds cut to its clip
    /// grown by [`MARGIN`].
    covered: Rect,
}

/// A layer's change that is all of it (cut to its texture when painted).
const EVERYWHERE: Rect = Rect::new(-1e12, -1e12, 1e12, 1e12);

/// How far past a layer's clip (device px) its texture holds the element, so a layer that moves a little shows what it
/// brings into view without a repaint.
const MARGIN: f64 = 384.0;

/// Frames a candidate must be compositable in a row before it goes from the document's paint to a layer (it leaves at
/// once): one that would go in and out (a moving layer passing under other content, a fade returning to 1) costs a
/// document repaint and a texture paint each time.
const ENTER_AFTER: u32 = 3;

/// A candidate's state from frame to frame.
struct Record {
    node: NodeId,
    /// What blitz-dom measured: its bounds in its root's space, and whether its paint fades as a texture would.
    bounds: Rect,
    opacity_safe: bool,
    /// Its texture must be painted again (its content changed, or it has none).
    content: bool,
    /// Its local change not yet in the document (an in-place candidate's), in its root's space.
    changed: Rect,
    /// The document reached it this frame (it has a hit in the probe): its transform, opacity and clip are current.
    reached: bool,
    affine: Affine,
    /// Its border box in its own space (device px), for an embedder's effect ([`LayerDraw::border_box`]).
    border: Rect,
    /// The element's effective `zoom`: its own CSS px in the document's.
    zoom: f32,
    opacity: f32,
    clip: Rect,
    /// Where it shows in the window (its bounds under its transform, clipped).
    screen: Rect,
    /// Composited this frame, and last frame; where it showed last frame.
    composited: bool,
    was_composited: bool,
    shown: Option<Rect>,
    /// The transform it composited at last frame (a transform that held a frame has settled).
    last_affine: Option<Affine>,
    /// What it was last composited with: its transform, opacity and clip.
    drawn: Option<(Affine, f32, Rect)>,
    /// Its transform, opacity and clip last frame, composited or not: a candidate the document paints is repainted
    /// there when any of them changed.
    seen: Option<(Affine, f32, Rect)>,
    /// Frames in a row it could have been composited.
    ok_frames: u32,
    /// On the GPU thread's present: the texture published before the current one, painted into next.
    spare: Option<wgpu::Texture>,
    texture: Option<Texture>,
}

/// The window's layers.
#[derive(Default)]
struct Layers {
    records: Vec<Record>,
    probe: Option<LayerProbe>,
    /// Each record's hit in the probe (index into `probe.hits`), by node.
    hit_of: HashMap<NodeId, usize>,
    /// The window size and scale the probe was made at.
    probe_key: Option<(u32, u32, u32)>,
    /// Decide the candidates again at the next update.
    recheck: bool,
    /// A layer's transform has not settled to a whole-pixel move of its raster: the next frame paints it again.
    unsettled: bool,
    /// The window's scale at the last update.
    scale: f32,
    /// The embedder's hooks animate the layers ([`LayerHooks::sync`]).
    hooks_animate: bool,
    /// Where the updates' time went since the last trace line (ns): the resolve, the candidates, the damage pass, the
    /// probe, the decision; and how many probes ran.
    spent: [u64; 5],
    probes: u32,
    /// Textures painted since the last trace line (of them, `partial` only in part), and the composite's encoding time.
    painted: u32,
    partial: u32,
    /// The textures' paints since the last trace line: all of it, and of that the scenes' encoding from the document and
    /// Vello's renders (blitz-ui `LayerProfile`; the rest is textures made and copied).
    paint_ns: [u64; 3],
    paints_total: u64,
    composite_ns: u64,
}

thread_local! {
    static LAYERS: RefCell<Layers> = RefCell::new(Layers::default());
}

/// Before the document's paint, the document resolved at `now`: the candidates decided again when the document
/// `changed` (a mutation, input, a resize) or a root restyled, what changed in each measured (blitz-dom
/// `take_layer_damage`), where each would paint probed again when anything but the layers moved, and each composited
/// or painted in place (blitz-paint's marks set for the document's paint, the document damaged where that changed).
/// A page canvas the window composites itself must be drawn by the document (blitz-paint `set_canvas_image`) while
/// this runs, so the probe places it in paint order like any other draw.
pub fn update(doc: &mut BaseDocument, scale: f32, size: (u32, u32), now: f64, changed: bool) -> Update {
    if !enabled() {
        return Update::default();
    }
    LAYERS.with(|l| l.borrow_mut().update(doc, scale, size, now, changed))
}

/// What an [`update`] changed.
#[derive(Clone, Copy, Debug, Default)]
pub struct Update {
    /// The window must composite again: a layer moved, faded or changed, or went in or out of the document.
    pub composite: bool,
    /// What the document paints changed beyond its own damage: a layer went in or out of it, or the candidates did (what
    /// is painted after the page canvas, say, is decided again).
    pub marks: bool,
}

/// After the document's paint: the textures of composited layers that changed, or whose transform settled, painted.
pub fn paint(doc: &BaseDocument, painter: &mut blitz_ui::gpu_paint::GpuUiPainter, scale: f32, device: &wgpu::Device, queue: &wgpu::Queue, fresh_textures: bool) {
    if !enabled() {
        return;
    }
    let started = std::time::Instant::now();
    let before = painter.layers;
    LAYERS.with(|l| {
        let mut l = l.borrow_mut();
        l.paint(doc, painter, scale, device, queue, fresh_textures);
        if painter.layers.paints != before.paints {
            l.paint_ns[0] += started.elapsed().as_nanos() as u64;
            l.paint_ns[1] += painter.layers.scene_ns - before.scene_ns;
            l.paint_ns[2] += painter.layers.render_ns - before.render_ns;
        }
    });
}

/// How many layer textures have been painted (a count that moves with each).
pub fn paints() -> u64 {
    LAYERS.with(|l| l.borrow().paints_total)
}

/// Whether a layer waits for a frame to settle its texture, or the embedder's hooks want one (the window makes one).
pub fn wants_frame() -> bool {
    enabled()
        && (LAYERS.with(|l| {
            let l = l.borrow();
            l.unsettled || l.hooks_animate
        }) || hooks().is_some_and(|h| h.wants_frame()))
}

/// The composited layers as drawn now, in paint order: what the window composites over the document.
pub fn draws() -> Vec<LayerDraw> {
    if !enabled() {
        return Vec::new();
    }
    LAYERS.with(|l| l.borrow().draws())
}

/// One composited layer as the window draws it over the document (the layer record of the hand-off's Layer API).
#[derive(Clone, Debug)]
pub struct LayerDraw {
    /// The layer's root element (blitz-dom `NodeId::as_u64`).
    pub node: u64,
    /// Its place in paint order among the frame's layers (0 first, drawn first).
    pub order: usize,
    /// Its texture: `Rgba8Unorm`, straight alpha (Vello's), `TEXTURE_BINDING`. The element at opacity 1 as the document
    /// would paint it on the window at the transform of the texture's paint, cut to its clip grown by [`MARGIN`].
    pub texture: wgpu::Texture,
    /// Counts the texture's paints: it moves whenever the texture's pixels changed (a new texture or a repaint).
    pub version: u64,
    /// The window pixel (device px) of the texture's top-left at the transform it was painted at: a whole pixel.
    pub origin: (f64, f64),
    /// Texture pixels to window pixels (device px): a whole-pixel translation while the layer stands where it was
    /// painted.
    pub transform: Affine,
    /// The element's opacity, applied to the whole texture.
    pub opacity: f32,
    /// The window rect (device px) the layers around it clip it to; fractional edges cover pixels partly.
    pub clip: Rect,
    /// Where it shows in the window (device px): its bounds under `transform`, clipped.
    pub rect: Rect,
    /// The window's scale (device px per CSS px).
    pub scale: f32,
    /// The root's border box in texture pixels (its bounding box under the texture's paint transform: the box itself
    /// unless that transform rotates or skews it). Where an embedder's effect measures the element from.
    pub border_box: Rect,
    /// Texture pixels per CSS px of the root (the window's scale times the root's `zoom` and its own scale at the
    /// texture's paint).
    pub texel_scale: f32,
}

/// An embedder's part in the window's layers (the effects pass): its own reasons to promote an element, a look at the
/// layers each frame, and a draw of a layer in place of the plain blit. Installed once with [`set_hooks`]; called on
/// the window's thread (`promote`, `sync`) and on the thread that composites (`prepare`, `draw`: the window's, or the
/// GPU thread's present).
pub trait LayerHooks: Send + Sync {
    /// Whether `node` is promoted for a reason of the embedder's (it must still be a stacking context, with no blend:
    /// blitz-dom `compositor_layer_candidates`). Asked when the window decides its candidates (the document changed).
    fn promote(&self, _doc: &BaseDocument, _node: NodeId) -> bool {
        false
    }
    /// How far (device px) the embedder draws `node`'s layer past its bounds (a glow): where it shows, for the check that
    /// nothing the document paints after it is touched.
    fn reach(&self, _doc: &BaseDocument, _node: NodeId) -> f64 {
        0.0
    }
    /// Each frame the window updates its layers, with the document resolved at `now` (seconds) and the layers it will
    /// composite: answers whether they animate on their own (the window then composites the next frame too).
    fn sync(&self, _doc: &BaseDocument, _layers: &[LayerDraw], _now: f64) -> bool {
        false
    }
    /// Whether the embedder wants a frame though nothing of the document's changed and nothing animates (an input its
    /// effects follow moved, such as the pointer): asked whenever the window decides whether to make one.
    fn wants_frame(&self) -> bool {
        false
    }
    /// Before the composite's render pass (`encoder` open, no pass begun): what [`Self::draw`] needs for `layers`
    /// (uniforms, masks), into a `target` of `size` px in `format`.
    fn prepare(&self, _device: &wgpu::Device, _queue: &wgpu::Queue, _encoder: &mut wgpu::CommandEncoder, _size: (u32, u32), _format: wgpu::TextureFormat, _layers: &[LayerDraw]) -> Option<Box<dyn std::any::Any + Send>> {
        None
    }
    /// Whether [`Self::draw`] will draw `layer` with what [`Self::prepare`] made (`prepared`): the core then makes no
    /// bind group for its plain blit. A layer it takes must be drawn by `draw`; one it does not take may still be.
    fn takes(&self, _prepared: &(dyn std::any::Any + Send), _layer: &LayerDraw) -> bool {
        false
    }
    /// In the composite's pass, layer `layer` (`layers[layer.order]`): draws it and answers true, or answers false for
    /// the plain blit. `prepared` is what [`Self::prepare`] made.
    fn draw(&self, _prepared: &(dyn std::any::Any + Send), _pass: &mut wgpu::RenderPass<'_>, _layer: &LayerDraw, _size: (u32, u32)) -> bool {
        false
    }
}

static HOOKS: std::sync::RwLock<Option<std::sync::Arc<dyn LayerHooks>>> = std::sync::RwLock::new(None);

/// Installs the embedder's [`LayerHooks`] (replacing any before).
pub fn set_hooks(hooks: std::sync::Arc<dyn LayerHooks>) {
    *HOOKS.write().unwrap_or_else(|e| e.into_inner()) = Some(hooks);
}

/// Whether an embedder's [`LayerHooks`] are installed.
pub fn has_hooks() -> bool {
    HOOKS.read().unwrap_or_else(|e| e.into_inner()).is_some()
}

fn hooks() -> Option<std::sync::Arc<dyn LayerHooks>> {
    HOOKS.read().unwrap_or_else(|e| e.into_inner()).clone()
}

/// The trace line for this frame's layers (SCRIPTC_HOST_TRACE), when there are any: how many are composited of the
/// candidates, their textures' memory, the textures painted since the last line and the composite's encoding time.
pub fn trace_line() -> Option<String> {
    if !enabled() {
        return None;
    }
    LAYERS.with(|l| {
        let mut l = l.borrow_mut();
        if l.records.is_empty() && l.painted == 0 {
            return None;
        }
        let composited = l.records.iter().filter(|r| r.composited).count();
        let bytes: u64 = l.records.iter().filter_map(|r| r.texture.as_ref()).map(|t| u64::from(t.texture.width()) * u64::from(t.texture.height()) * 4).sum();
        let ms = |ns: u64| ns as f64 / 1e6;
        let line = format!(
            "  layers: {composited} composited of {}, textures {:.2} MB, {} painted ({} in part; {:.3} ms: scene {:.3}, render {:.3}), composite {:.3} ms; update: resolve {:.3}, candidates {:.3}, damage {:.3}, probe {:.3} ({}), decide {:.3} ms",
            l.records.len(),
            bytes as f64 / (1024.0 * 1024.0),
            l.painted,
            l.partial,
            ms(l.paint_ns[0]),
            ms(l.paint_ns[1]),
            ms(l.paint_ns[2]),
            ms(l.composite_ns),
            ms(l.spent[0]),
            ms(l.spent[1]),
            ms(l.spent[2]),
            ms(l.spent[3]),
            l.probes,
            ms(l.spent[4]),
        );
        l.painted = 0;
        l.partial = 0;
        l.paint_ns = [0; 3];
        l.composite_ns = 0;
        l.spent = [0; 5];
        l.probes = 0;
        Some(line)
    })
}

/// Counts a composite's encoding time toward the trace.
pub fn note_composite(ns: u64) {
    if enabled() {
        LAYERS.with(|l| l.borrow_mut().composite_ns += ns);
    }
}

/// SCRIPTC_HOST_LAYERS_FILTER=1: a layer moving by a fractional translation is resampled (bilinear) at its exact place,
/// as scales and rotations are; by default it is snapped to whole device pixels until it holds still. Read once.
fn filter_moves() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var("SCRIPTC_HOST_LAYERS_FILTER").as_deref() == Ok("1"))
}

/// `delta` with its translation rounded to whole pixels, when it is a translation alone (else as it is).
fn snap_translation(delta: Affine) -> Affine {
    let c = delta.as_coeffs();
    const E: f64 = 1e-6;
    if (c[0] - 1.0).abs() < E && c[1].abs() < E && c[2].abs() < E && (c[3] - 1.0).abs() < E {
        Affine::translate((c[4].round(), c[5].round()))
    } else {
        delta
    }
}

/// Whether `delta` moves by whole pixels only (no scale, rotation, skew or fraction).
fn whole_pixel_move(delta: Affine) -> bool {
    let c = delta.as_coeffs();
    const E: f64 = 1e-6;
    (c[0] - 1.0).abs() < E && c[1].abs() < E && c[2].abs() < E && (c[3] - 1.0).abs() < E && (c[4] - c[4].round()).abs() < E && (c[5] - c[5].round()).abs() < E
}

impl Layers {
    fn update(&mut self, doc: &mut BaseDocument, scale: f32, size: (u32, u32), now: f64, changed: bool) -> Update {
        let update = self.update_layers(doc, scale, size, now, changed);
        // The embedder's look at the layers (an effect's clock), and whether they animate on their own.
        self.hooks_animate = match hooks() {
            Some(h) => {
                let draws = self.draws();
                h.sync(doc, &draws, now)
            }
            None => false,
        };
        Update { composite: update.composite || self.hooks_animate, ..update }
    }

    fn update_layers(&mut self, doc: &mut BaseDocument, scale: f32, size: (u32, u32), now: f64, changed: bool) -> Update {
        let mut t = std::time::Instant::now();
        let mut lap = |slot: usize, spent: &mut [u64; 5]| {
            let now = std::time::Instant::now();
            spent[slot] += now.duration_since(t).as_nanos() as u64;
            t = now;
        };
        doc.resolve(now);
        lap(0, &mut self.spent);
        self.scale = scale;
        let key = (size.0, size.1, scale.to_bits());
        let mut structure = false;
        if changed || self.recheck || self.probe_key.is_none_or(|k| k != key) {
            structure |= self.decide_candidates(doc);
            self.recheck = false;
        }
        lap(1, &mut self.spent);
        let mut damage = doc.take_layer_damage();
        if damage.iter().any(|d| d.restyled) && self.decide_candidates(doc) {
            structure = true;
            damage = merge(damage, doc.take_layer_damage());
        }
        lap(2, &mut self.spent);
        // A layer whose bounds changed is probed again (its sentinel's extent); one whose content changed inside the same
        // bounds is not: what the probe answers (its parent transform, the clips around it, the document's draws) is
        // the document's, which did not change.
        let mut bounds_changed = false;
        for d in &damage {
            if let Some(r) = self.records.iter_mut().find(|r| r.node == d.root) {
                bounds_changed |= r.bounds != d.bounds;
                r.bounds = d.bounds;
                r.opacity_safe = d.opacity_safe;
                if d.content {
                    r.changed = if r.content { r.changed.union(d.changed) } else { d.changed };
                    r.content = true;
                }
            }
        }
        if self.records.is_empty() {
            self.probe = None;
            self.hit_of.clear();
            self.unsettled = false;
            blitz_paint::set_layer_paint(None);
            return Update { composite: structure, marks: structure };
        }
        // Where each candidate paints, probed again when anything else in the document changed, a layer's bounds
        // changed, the set or the window did.
        let document = !matches!(doc.pending_paint_damage(), PaintDamage::None);
        if structure || document || bounds_changed || self.probe.is_none() || self.probe_key != Some(key) {
            let marks: Vec<(NodeId, Rect)> = self.records.iter().map(|r| (r.node, r.bounds)).collect();
            let probe = probe_layers(doc, f64::from(scale), size.0, size.1, &marks);
            self.hit_of = probe.hits.iter().enumerate().map(|(i, h)| (h.node, i)).collect();
            self.probe = Some(probe);
            self.probe_key = Some(key);
            self.probes += 1;
        }
        lap(3, &mut self.spent);
        let probe = self.probe.as_ref().expect("probed");
        let window = Rect::new(0.0, 0.0, f64::from(size.0), f64::from(size.1));
        // Each candidate's transform, opacity and place now (the probe's parent transform, its own offset and transform
        // as resolved: what the hit test reads).
        for r in &mut self.records {
            r.reached = false;
            let (Some(&h), Some(node)) = (self.hit_of.get(&r.node), doc.get_node(r.node)) else { continue };
            let hit = &probe.hits[h];
            let location = node.final_layout().location;
            r.affine = hit.parent
                * Affine::translate((f64::from(location.x) * f64::from(scale), f64::from(location.y) * f64::from(scale)))
                * node.transform().as_deref().copied().unwrap_or_default();
            let size = node.final_layout().size;
            r.border = Rect::new(0.0, 0.0, f64::from(size.width) * f64::from(scale), f64::from(size.height) * f64::from(scale));
            (r.opacity, r.zoom) = node.primary_styles().map_or((1.0, 1.0), |s| (s.get_effects().opacity, s.effective_zoom.value()));
            r.clip = hit.clip.intersect(window);
            r.screen = r.affine.transform_rect_bbox(r.bounds).intersect(r.clip);
            r.reached = true;
        }
        // Composited or in place, the last in paint order first: an in-place candidate is document paint over the
        // ones before it.
        let mut over: Vec<Rect> = Vec::new();
        let mut order: Vec<usize> = (0..self.records.len()).filter(|&i| self.records[i].reached).collect();
        order.sort_by_key(|&i| std::cmp::Reverse(self.hit_of[&self.records[i].node]));
        let hooks = hooks();
        for &i in &order {
            let r = &self.records[i];
            let hit = &probe.hits[self.hit_of[&r.node]];
            let full = r.affine.transform_rect_bbox(r.bounds);
            let fits = full.width() <= MAX_SIDE && full.height() <= MAX_SIDE && full.is_finite() && r.affine.determinant().abs() > 1e-9;
            // Where it shows, with what an embedder's effect draws past it, and while it moves a pixel more: a moving
            // translation is drawn snapped to whole device pixels (`draws`), up to half a pixel past its exact place.
            let reach = hooks.as_ref().map_or(0.0, |h| h.reach(doc, r.node).max(0.0));
            let snapping = if !filter_moves() && r.last_affine.is_some_and(|a| a != r.affine) { 1.0 } else { 0.0 };
            let shows = r.screen.inflate(reach + snapping, reach + snapping);
            let ok = hit.plain && fits && (r.opacity >= 1.0 || r.opacity_safe) && !probe.overlaps(hit, shows) && !over.iter().any(|o| overlap(*o, shows));
            let r = &mut self.records[i];
            r.ok_frames = if ok { r.ok_frames.saturating_add(1) } else { 0 };
            // In at once when it starts as a layer's (a new candidate), else after ENTER_AFTER frames; out at once.
            let composited = ok && (r.was_composited || r.ok_frames >= ENTER_AFTER || r.seen.is_none());
            if !composited {
                over.push(r.screen);
            }
            r.composited = composited;
        }
        // The document damaged where a candidate went in or out of it, or changed in it.
        let mut moved = structure;
        let mut marks = structure;
        let mut skip = HashMap::new();
        for r in &mut self.records {
            if !r.reached {
                r.composited = false;
            }
            let now_shown = r.reached.then_some(r.screen);
            match (r.was_composited, r.composited) {
                // Out of the document: where it painted there, and where it is now; its texture painted afresh (what
                // changed while the document painted it is not in the one it had).
                (false, true) => {
                    for rect in r.shown.iter().chain(now_shown.iter()) {
                        doc.damage_region(*rect);
                    }
                    r.content = true;
                    moved = true;
                    marks = true;
                }
                // Into the document where it is now (where it was composited, the document is right).
                (true, false) => {
                    for rect in now_shown.iter() {
                        doc.damage_region(*rect);
                    }
                    moved = true;
                    marks = true;
                }
                // Painted by the document: repainted where it was and is when its place, transform, opacity or clip
                // changed (its root's restyle in those alone damages nothing in the document), else where it changed.
                (false, false) => {
                    let now_seen = r.reached.then_some((r.affine, r.opacity, r.clip));
                    if r.shown != now_shown || r.seen != now_seen {
                        for rect in r.shown.iter().chain(now_shown.iter()) {
                            doc.damage_region(*rect);
                        }
                    } else if r.content && r.reached {
                        doc.damage_region(r.affine.transform_rect_bbox(r.changed).intersect(r.clip));
                    }
                    r.content = false;
                }
                (true, true) => {
                    if r.content || r.drawn != Some((r.affine, r.opacity, r.clip)) {
                        moved = true;
                    }
                }
            }
            r.drawn = r.composited.then_some((r.affine, r.opacity, r.clip));
            r.seen = r.reached.then_some((r.affine, r.opacity, r.clip));
            if r.composited {
                skip.insert(r.node, blitz_paint::LayerPaint::Skip);
                if r.texture.is_none() {
                    r.content = true;
                }
            }
            r.was_composited = r.composited;
            r.shown = now_shown;
        }
        blitz_paint::set_layer_paint(Some(skip));
        lap(4, &mut self.spent);
        Update { composite: moved, marks }
    }

    /// The candidates decided again; the records follow them (a new one starts painted in place, wanting a texture).
    /// Answers whether they changed.
    fn decide_candidates(&mut self, doc: &mut BaseDocument) -> bool {
        let candidates = {
            let d: &BaseDocument = doc;
            match hooks() {
                Some(h) => d.compositor_layer_candidates(&|n| h.promote(d, n.id)),
                None => d.compositor_layer_candidates(&|_| false),
            }
        };
        if !doc.set_compositor_layers(&candidates) {
            return false;
        }
        let mut old: Vec<Record> = std::mem::take(&mut self.records);
        for node in candidates {
            let record = match old.iter().position(|r| r.node == node) {
                Some(at) => old.swap_remove(at),
                None => Record {
                    node,
                    bounds: Rect::ZERO,
                    opacity_safe: false,
                    content: true,
                    changed: Rect::ZERO,
                    reached: false,
                    affine: Affine::IDENTITY,
                    border: Rect::ZERO,
                    zoom: 1.0,
                    opacity: 1.0,
                    clip: Rect::ZERO,
                    screen: Rect::ZERO,
                    composited: false,
                    was_composited: false,
                    shown: None,
                    last_affine: None,
                    drawn: None,
                    seen: None,
                    ok_frames: 0,
                    spare: None,
                    texture: None,
                },
            };
            self.records.push(record);
        }
        // Gone: painted by the document again where they showed (as elements of the document now).
        for r in old {
            if let Some(rect) = r.shown.filter(|_| r.was_composited) {
                doc.damage_region(rect);
            }
        }
        // Probe again: the marks are other elements.
        self.probe = None;
        true
    }

    fn paint(&mut self, doc: &BaseDocument, painter: &mut blitz_ui::gpu_paint::GpuUiPainter, scale: f32, device: &wgpu::Device, queue: &wgpu::Queue, fresh_textures: bool) {
        self.unsettled = false;
        let mut jobs: Vec<(NodeId, Affine, wgpu::Texture, Option<(u32, u32, u32, u32)>)> = Vec::new();
        let mut kept: Option<wgpu::CommandEncoder> = None;
        for r in &mut self.records {
            if !r.composited {
                r.last_affine = None;
                continue;
            }
            let settled = r.last_affine == Some(r.affine);
            let resample = r.texture.as_ref().is_some_and(|t| !whole_pixel_move(r.affine * t.raster.inverse()));
            // What shows now must be in what the texture holds (moved with the layer since its paint).
            let uncovered = r.texture.as_ref().is_some_and(|t| !(r.affine * t.raster.inverse()).transform_rect_bbox(t.covered).inflate(0.5, 0.5).contains_rect(r.screen));
            if uncovered {
                r.content = true;
                r.changed = EVERYWHERE;
            }
            if !(r.content || r.texture.is_none() || (resample && settled)) {
                if resample {
                    self.unsettled = true;
                }
                r.last_affine = Some(r.affine);
                continue;
            }
            // The element's bounds on the window, cut to its clip grown by MARGIN, on whole pixels.
            let full = r.affine.transform_rect_bbox(r.bounds).intersect(r.clip.inflate(MARGIN, MARGIN));
            let covered = Rect::new(full.x0.floor(), full.y0.floor(), full.x1.ceil().max(full.x0.floor() + 1.0), full.y1.ceil().max(full.y0.floor() + 1.0));
            let origin = (covered.x0, covered.y0);
            let (w, h) = (covered.width() as u32, covered.height() as u32);
            let raster = Affine::translate((-origin.0, -origin.1)) * r.affine;
            // Only what changed, when the texture holds the rest as it would be painted now: the same window rect, and at
            // its raster's transform or a whole-pixel move of it (its pixels are this transform's then).
            let fits = !resample && r.texture.as_ref().is_some_and(|t| t.texture.width() == w && t.texture.height() == h && (r.affine * t.raster.inverse()).transform_rect_bbox(t.covered) == covered);
            let region = if fits && r.content {
                let at = raster.transform_rect_bbox(r.changed).inflate(1.0, 1.0).intersect(Rect::new(0.0, 0.0, f64::from(w), f64::from(h)));
                let (x0, y0, x1, y1) = (at.x0.floor().max(0.0), at.y0.floor().max(0.0), at.x1.ceil().min(f64::from(w)), at.y1.ceil().min(f64::from(h)));
                (x1 > x0 && y1 > y0 && (x1 - x0) * (y1 - y0) < 0.6 * f64::from(w) * f64::from(h)).then(|| (x0 as u32, y0 as u32, (x1 - x0) as u32, (y1 - y0) as u32))
            } else {
                None
            };
            // A texture of its own each time where another thread may still composite the last one (the last one's
            // pixels copied into it first when only a region is painted).
            let reuse = !fresh_textures && fits;
            // On the GPU thread's present, the texture published before the current one, once it is the same size: the
            // present thread composites only what the window published last, under the lock the window publishes
            // under, so the one before is done with (its composite submitted ahead of anything painted now).
            let spare = r.spare.take().filter(|t| fresh_textures && t.width() == w && t.height() == h);
            let texture = if reuse {
                r.texture.take().expect("reused").texture
            } else {
                let texture = spare.unwrap_or_else(|| device.create_texture(&wgpu::TextureDescriptor {
                    label: Some("scriptc-host layer"),
                    size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format: blitz_ui::gpu_paint::TARGET_FORMAT,
                    usage: wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST | wgpu::TextureUsages::COPY_SRC,
                    view_formats: &[],
                }));
                if let (Some(_), Some(old)) = (region, r.texture.as_ref()) {
                    // With the other layers' copies, in one submission ahead of their paint.
                    let encoder = kept.get_or_insert_with(|| device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("scriptc-host layers kept") }));
                    encoder.copy_texture_to_texture(old.texture.as_image_copy(), texture.as_image_copy(), wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 });
                }
                texture
            };
            // Painted below with the others (blitz-ui `paint_layers`: one Vello render for them all).
            jobs.push((r.node, raster, texture.clone(), region));
            if region.is_some() {
                self.partial += 1;
            }
            self.painted += 1;
            self.paints_total += 1;
            let before = r.texture.replace(Texture { texture, raster: r.affine, origin, version: self.paints_total, covered });
            if fresh_textures {
                r.spare = before.map(|t| t.texture);
            }
            r.content = false;
            r.last_affine = Some(r.affine);
        }
        if let Some(encoder) = kept {
            queue.submit([encoder.finish()]);
        }
        if !jobs.is_empty() {
            let jobs: Vec<blitz_ui::gpu_paint::LayerJob<'_>> = jobs.iter().map(|(node, transform, target, region)| blitz_ui::gpu_paint::LayerJob { node: *node, transform: *transform, target, region: *region }).collect();
            if let Err(e) = painter.paint_layers(doc, scale, &jobs) {
                eprintln!("scriptc-host window: layer paint: {e}");
            }
        }
    }

    fn draws(&self) -> Vec<LayerDraw> {
        let Some(probe) = &self.probe else { return Vec::new() };
        let mut out = Vec::new();
        for hit in &probe.hits {
            let Some(r) = self.records.iter().find(|r| r.node == hit.node) else { continue };
            let Some(t) = r.texture.as_ref().filter(|_| r.composited && r.opacity > 0.0) else { continue };
            // Texture pixels to the window at the raster's transform, then the change since: a translation alone snapped
            // to whole device pixels (sharp; at most half a pixel off while it moves, and painted exactly once it holds),
            // a scale or rotation resampled.
            let delta = r.affine * t.raster.inverse();
            let delta = if filter_moves() { delta } else { snap_translation(delta) };
            let transform = delta * Affine::translate(t.origin);
            // The root's own space to texture pixels: the raster's transform, less the texture's origin.
            let to_texture = Affine::translate((-t.origin.0, -t.origin.1)) * t.raster;
            out.push(LayerDraw {
                node: r.node.as_u64(),
                order: out.len(),
                texture: t.texture.clone(),
                version: t.version,
                origin: t.origin,
                transform,
                opacity: r.opacity,
                clip: r.clip,
                rect: r.screen,
                scale: self.scale,
                border_box: to_texture.transform_rect_bbox(r.border),
                texel_scale: (f64::from(self.scale * r.zoom) * to_texture.determinant().abs().sqrt()) as f32,
            });
        }
        out
    }
}

/// Two takes of layer damage in one: each layer's content and change from either, its bounds from the later.
fn merge(first: Vec<LayerDamage>, later: Vec<LayerDamage>) -> Vec<LayerDamage> {
    later
        .into_iter()
        .map(|mut d| {
            if let Some(f) = first.iter().find(|f| f.root == d.root).filter(|f| f.content) {
                d.changed = if d.content { d.changed.union(f.changed) } else { f.changed };
                d.content = true;
            }
            d
        })
        .collect()
}

// ---- The composite ----------------------------------------------------------------------------------------------

/// The layer pipeline for a target format: a quad of the texture under its transform, sampled bilinear, its alpha
/// times the layer's opacity and the clip's coverage of each pixel (a fractional clip edge antialiased as Vello's),
/// blended as straight alpha (Vello's) over what the target holds.
pub struct LayerPipeline {
    layout: wgpu::BindGroupLayout,
    pipeline: wgpu::RenderPipeline,
    sampler: wgpu::Sampler,
}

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

impl LayerPipeline {
    fn new(device: &wgpu::Device, format: wgpu::TextureFormat) -> LayerPipeline {
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("scriptc-host layer composite"), source: wgpu::ShaderSource::Wgsl(SHADER.into()) });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("scriptc-host layer"),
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
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(&layout)], ..Default::default() });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("scriptc-host layer composite"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState { module: &module, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState { format, blend: Some(wgpu::BlendState::ALPHA_BLENDING), write_mask: wgpu::ColorWrites::ALL })],
            }),
            primitive: wgpu::PrimitiveState { topology: wgpu::PrimitiveTopology::TriangleStrip, ..Default::default() },
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor { mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, ..Default::default() });
        LayerPipeline { layout, pipeline, sampler }
    }

    /// The pipeline for `format` on `device`, made once per format.
    pub fn get(device: &wgpu::Device, format: wgpu::TextureFormat) -> std::sync::Arc<LayerPipeline> {
        static MADE: std::sync::Mutex<Vec<(wgpu::TextureFormat, std::sync::Arc<LayerPipeline>)>> = std::sync::Mutex::new(Vec::new());
        let mut made = MADE.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, p)) = made.iter().find(|(f, _)| *f == format) {
            return p.clone();
        }
        let p = std::sync::Arc::new(LayerPipeline::new(device, format));
        made.push((format, p.clone()));
        p
    }

    /// The composite of `layers` into a target of `size` px: their uniforms and bind groups, and the embedder's
    /// preparation ([`LayerHooks::prepare`]) with `encoder` before the render pass. [`Composite::draw`] draws them in
    /// the pass.
    pub fn prepare(self: &std::sync::Arc<Self>, device: &wgpu::Device, queue: &wgpu::Queue, encoder: &mut wgpu::CommandEncoder, size: (u32, u32), format: wgpu::TextureFormat, layers: Vec<LayerDraw>) -> Composite {
        let started = std::time::Instant::now();
        let hooks = hooks();
        let prepared = hooks.as_ref().filter(|_| !layers.is_empty()).and_then(|h| h.prepare(device, queue, encoder, size, format, &layers));
        let mut groups = Vec::with_capacity(layers.len());
        if !layers.is_empty() {
            const STRIDE: u64 = 256;
            // This thread's uniform buffer, grown when the layers outgrow it, and its bind groups by texture and slot (each
            // composite's own thread: the window's and the present thread's never share one, so a write for one composite
            // is never taken by the other's draws).
            let buffer = COMPOSITE_CACHE.with(|c| {
                let mut c = c.borrow_mut();
                if c.buffer.as_ref().is_none_or(|(_, slots)| *slots < layers.len()) {
                    let slots = layers.len().next_power_of_two().max(8);
                    let buffer = device.create_buffer(&wgpu::BufferDescriptor {
                        label: Some("scriptc-host layers"),
                        size: STRIDE * slots as u64,
                        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                        mapped_at_creation: false,
                    });
                    c.buffer = Some((buffer, slots));
                    c.groups.clear();
                }
                c.buffer.as_ref().expect("made").0.clone()
            });
            let mut bytes = vec![0u8; (STRIDE as usize) * layers.len()];
            for (i, l) in layers.iter().enumerate() {
                let c = l.transform.as_coeffs();
                let (w, h) = (l.texture.width() as f32, l.texture.height() as f32);
                let params: [f32; 16] = [
                    c[0] as f32, c[1] as f32, c[2] as f32, c[3] as f32,
                    c[4] as f32, c[5] as f32, w, h,
                    l.clip.x0 as f32, l.clip.y0 as f32, l.clip.x1 as f32, l.clip.y1 as f32,
                    l.opacity, size.0 as f32, size.1 as f32, 0.0,
                ];
                for (j, v) in params.iter().enumerate() {
                    let at = i * STRIDE as usize + j * 4;
                    bytes[at..at + 4].copy_from_slice(&v.to_le_bytes());
                }
            }
            queue.write_buffer(&buffer, 0, &bytes);
            COMPOSITE_CACHE.with(|c| {
                let mut c = c.borrow_mut();
                let mut kept = Vec::with_capacity(layers.len());
                for (i, l) in layers.iter().enumerate() {
                    // A layer the embedder's draw takes needs no plain blit.
                    if let (Some(h), Some(p)) = (&hooks, &prepared)
                        && h.takes(p.as_ref(), l)
                    {
                        groups.push(None);
                        continue;
                    }
                    let group = match c.groups.iter().position(|(t, slot, _)| *t == l.texture && *slot == i) {
                        Some(at) => c.groups.swap_remove(at).2,
                        None => {
                            let view = l.texture.create_view(&wgpu::TextureViewDescriptor::default());
                            device.create_bind_group(&wgpu::BindGroupDescriptor {
                                label: None,
                                layout: &self.layout,
                                entries: &[
                                    wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&view) },
                                    wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&self.sampler) },
                                    wgpu::BindGroupEntry {
                                        binding: 2,
                                        resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding { buffer: &buffer, offset: i as u64 * STRIDE, size: std::num::NonZeroU64::new(64) }),
                                    },
                                ],
                            })
                        }
                    };
                    groups.push(Some(group.clone()));
                    kept.push((l.texture.clone(), i, group));
                }
                // Only this composite's: a texture no longer drawn is let go.
                c.groups = kept;
            });
        }
        Composite { pipeline: self.clone(), layers, groups, hooks, prepared, size, ns: started.elapsed().as_nanos() as u64 }
    }
}

/// A thread's composite allocations kept frame to frame: the uniform buffer (with its slots) and the bind groups of the
/// last composite, by texture and slot.
#[derive(Default)]
struct CompositeCache {
    buffer: Option<(wgpu::Buffer, usize)>,
    groups: Vec<(wgpu::Texture, usize, wgpu::BindGroup)>,
}

thread_local! {
    static COMPOSITE_CACHE: RefCell<CompositeCache> = RefCell::new(CompositeCache::default());
}

/// The layers of one composite, ready to draw in its pass ([`LayerPipeline::prepare`]).
pub struct Composite {
    pipeline: std::sync::Arc<LayerPipeline>,
    layers: Vec<LayerDraw>,
    /// Each layer's bind group for the plain blit; `None` for one the embedder's draw takes ([`LayerHooks::takes`]).
    groups: Vec<Option<wgpu::BindGroup>>,
    hooks: Option<std::sync::Arc<dyn LayerHooks>>,
    prepared: Option<Box<dyn std::any::Any + Send>>,
    size: (u32, u32),
    ns: u64,
}

impl Composite {
    /// Draws the layers into `pass`, in paint order: each the embedder's draw ([`LayerHooks::draw`]) or the plain one.
    pub fn draw(&self, pass: &mut wgpu::RenderPass<'_>) {
        if self.layers.is_empty() {
            return;
        }
        let started = std::time::Instant::now();
        let mut plain_set = false;
        for (l, group) in self.layers.iter().zip(&self.groups) {
            if let (Some(h), Some(p)) = (&self.hooks, &self.prepared)
                && h.draw(p.as_ref(), pass, l, self.size)
            {
                plain_set = false;
                continue;
            }
            let Some(group) = group else { continue };
            if !plain_set {
                // The whole target again (a hook's draw may have narrowed the viewport).
                pass.set_viewport(0.0, 0.0, self.size.0 as f32, self.size.1 as f32, 0.0, 1.0);
                pass.set_pipeline(&self.pipeline.pipeline);
                plain_set = true;
            }
            pass.set_bind_group(0, group, &[]);
            pass.draw(0..4, 0..1);
        }
        note_composite(self.ns + started.elapsed().as_nanos() as u64);
    }
}