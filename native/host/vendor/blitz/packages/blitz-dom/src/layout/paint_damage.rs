//! [fork] Paint damage: the regions of the window a frame changed, so a host can
//! repaint and upload only those instead of the whole frame (browsers do the same; a
//! static frame then costs nothing and a text change a small patch).
//!
//! Each resolve notes the elements carrying damage of their own (a restyle, a repaint-only
//! style change, changed text, a scroll), before that damage spreads up the tree
//! (`propagate_damage_flags`). When the host takes the damage (once per paint, however many
//! resolves the frame's forced layouts ran), every element's screen rectangle (its border box
//! grown by what it paints outside it: shadows, outlines, filters; through its transforms and
//! the scroll offsets above it, in device pixels) is measured and compared with the record
//! of the last paint. The damage is the union of the old and new rectangles of every element
//! that moved, resized, appeared, disappeared or carries damage of its own. A new viewport or
//! a viewport scroll makes the whole window damaged, as does the first frame.
//!
//! [fork] Compositor layers (`set_compositor_layers`): an element the embedder may draw from a texture of its own,
//! composited over the document with the element's transform and opacity. The elements a layer's root paints (those
//! whose containing-block chain reaches it) are measured in the root's own border-box space instead of the window's,
//! and their changes damage the layer (`take_layer_damage`), not the document. A change of the root's transform or
//! opacity alone, its style otherwise the same, damages neither: the embedder composites the texture again. The
//! embedder damages the document where a layer it paints in place changed (`damage_region`).

use blitz_traits::node_id::NodeId;
use kurbo::{Affine, Rect};
use style::properties::ComputedValues;
use style::servo_arc::Arc as ServoArc;

use crate::BaseDocument;

/// What a host must repaint since it last took the damage.
#[derive(Clone, Debug, PartialEq, Default)]
pub enum PaintDamage {
    /// Nothing changed.
    #[default]
    None,
    /// The whole window.
    Full,
    /// These regions, in device pixels (unioned where they overlap, at most a few).
    Regions(Vec<Rect>),
}

impl PaintDamage {
    fn add(&mut self, rect: Rect) {
        if rect.is_zero_area() || !rect.is_finite() {
            return;
        }
        match self {
            PaintDamage::Full => {}
            PaintDamage::None => *self = PaintDamage::Regions(vec![rect]),
            PaintDamage::Regions(list) => list.push(rect),
        }
    }

    /// Clip to the viewport, round out to whole pixels, merge overlapping regions and keep at
    /// most `MAX_REGIONS` (the two whose union grows least are merged first); a region set
    /// covering most of the window becomes `Full`.
    fn normalize(&mut self, width: f64, height: f64) {
        const MAX_REGIONS: usize = 6;
        let PaintDamage::Regions(list) = self else { return };
        let window = Rect::new(0.0, 0.0, width, height);
        let mut rects: Vec<Rect> = list
            .iter()
            .map(|r| r.intersect(window))
            .filter(|r| r.width() > 0.0 && r.height() > 0.0)
            .map(|r| Rect::new(r.x0.floor(), r.y0.floor(), r.x1.ceil(), r.y1.ceil()))
            .collect();
        loop {
            let mut merged = false;
            'outer: for i in 0..rects.len() {
                for j in i + 1..rects.len() {
                    if rects[i].overlaps(rects[j]) || rects[i].contains_rect(rects[j]) || rects[j].contains_rect(rects[i]) {
                        rects[i] = rects[i].union(rects[j]);
                        rects.swap_remove(j);
                        merged = true;
                        break 'outer;
                    }
                }
            }
            if !merged {
                break;
            }
        }
        while rects.len() > MAX_REGIONS {
            let (mut best, mut cost) = ((0, 1), f64::INFINITY);
            for i in 0..rects.len() {
                for j in i + 1..rects.len() {
                    let grow = rects[i].union(rects[j]).area() - rects[i].area() - rects[j].area();
                    if grow < cost {
                        (best, cost) = ((i, j), grow);
                    }
                }
            }
            rects[best.0] = rects[best.0].union(rects[best.1]);
            rects.swap_remove(best.1);
        }
        let area: f64 = rects.iter().map(|r| r.area()).sum();
        *self = if rects.is_empty() {
            PaintDamage::None
        } else if area > window.area() * 0.6 {
            PaintDamage::Full
        } else {
            PaintDamage::Regions(rects)
        };
    }
}

/// A node's slot in the tree's storage (NodeId's low 32 bits): the index of its entries in
/// the per-node vectors below, which also hold the id (a reused slot is another node).
#[inline]
fn slot(id: NodeId) -> usize {
    id.as_u64() as u32 as usize
}

/// Per-node entries by slot: the value for `id`, if its slot holds `id`'s.
#[inline]
fn lookup<T: Copy>(v: &[Option<(NodeId, T)>], id: NodeId) -> Option<T> {
    match v.get(slot(id)) {
        Some(Some((at, value))) if *at == id => Some(*value),
        _ => None,
    }
}

#[inline]
fn store<T>(v: &mut Vec<Option<(NodeId, T)>>, id: NodeId, value: T) {
    let at = slot(id);
    if v.len() <= at {
        v.resize_with(at + 1, || None);
    }
    v[at] = Some((id, value));
}

/// [fork] A box blitz-paint paints from the stacking context it is lifted to (a z-indexed box): that context, and the
/// box's offset from it (CSS px, before the box's own location: `HoistedPaintChild::position`).
type Hoisted = (NodeId, (f32, f32));

/// [fork] A layer's change that is all of it (cut to its bounds when taken).
const EVERYWHERE: Rect = Rect::new(-1e12, -1e12, 1e12, 1e12);

/// [fork] An element's rectangle as last measured, and the compositor layer it was measured in (None: the window).
#[derive(Clone, Copy, Debug, PartialEq)]
struct Rec {
    rect: Rect,
    layer: Option<NodeId>,
}

/// [fork] What changed in a compositor layer ([`BaseDocument::set_compositor_layers`]) since the embedder last took it
/// ([`BaseDocument::take_layer_damage`]).
#[derive(Clone, Debug, PartialEq)]
pub struct LayerDamage {
    /// The layer's root element.
    pub root: NodeId,
    /// What it paints changed (or it is new, or the window's viewport changed): its texture must be painted again. A
    /// change of the root's transform or opacity alone, its style otherwise the same, is not one.
    pub content: bool,
    /// The root's style changed in more than transform and opacity (its stacking, its effects, its layout): the
    /// embedder decides again which elements it composites.
    pub restyled: bool,
    /// Where its elements paint, in the root's border-box space (device px), each element's box grown by what it
    /// paints outside it and a pixel for antialiasing: what a texture of the layer must hold.
    pub bounds: Rect,
    /// With `content`: the part of it that changed (in the root's space), the old and new rects of what changed (all
    /// of `bounds` when the root itself did).
    pub changed: Rect,
    /// Whether the root's paint at an opacity under 1 is its paint at opacity 1 composited at that opacity, as a
    /// texture would be: always, unless the root has a filter (whose effect layer blitz-paint draws without the
    /// root's outline and outer box shadow).
    pub opacity_safe: bool,
}

/// [fork] A compositor layer's measurement state.
struct LayerState {
    root: NodeId,
    /// The root's style as last measured: its next restyle is compared with it.
    style: Option<ServoArc<ComputedValues>>,
    damage: LayerDamage,
}

/// The per-document state (part of [`BaseDocument`]).
#[derive(Default)]
pub(crate) struct PaintDamageState {
    /// Each element's screen rectangle as last painted, by slot.
    /// [fork] With the compositor layer it was measured in (its rectangle in the layer root's space then).
    rects: Vec<Option<(NodeId, Rec)>>,
    /// The record being measured (swapped with `rects`; kept for its allocation).
    next: Vec<Option<(NodeId, Rec)>>,
    /// Whether `rects` holds a record (none before the first measurement).
    measured: bool,
    /// The pass's memo: each element's transform to the window, by slot.
    affines: Vec<Option<(NodeId, Affine)>>,
    /// The pass's memo: how far (device px) its ancestors' filters spread an element's pixels, by slot.
    reach: Vec<Option<(NodeId, f64)>>,
    /// Elements damaged by their own changes since the last measurement, by slot (a bit each), and listed.
    own_bits: Vec<u64>,
    own: Vec<NodeId>,
    /// [fork] Of those, the elements whose damage was more than a restyle's paint (`CONTENT_DAMAGE`, or layout), by
    /// slot: a compositor layer's root among them repaints its texture whatever its style.
    content_bits: Vec<u64>,
    /// [fork] The compositor layers the embedder set, in its order, and each layer's root by slot (its index).
    layers: Vec<LayerState>,
    layer_slots: Vec<Option<(NodeId, usize)>>,
    /// [fork] The layers changed since the last measurement: elements may have moved between the window and a layer.
    layers_changed: bool,
    /// [fork] The pass's memo: the layer each element paints in (its index), by slot.
    layer_of: Vec<Option<(NodeId, Option<usize>)>>,
    /// [fork] The pass's memo: each layer member's transform to its root's border-box space, by slot.
    local: Vec<Option<(NodeId, Affine)>>,
    /// The viewport (size, scale, scroll) the record was measured in.
    viewport: Option<(u32, u32, u64, u64, u64)>,
    /// Damage accumulated since the host last took it.
    pending: PaintDamage,
    /// Whether to track it at all (a host opts in with `track_paint_damage`).
    pub(crate) enabled: bool,
}

impl PaintDamageState {
    /// `id` carries damage of its own (`propagate_damage_flags`, during a resolve).
    /// [fork] `damage` is that damage: more than a restyle's paint damage notes the element in `content_bits`.
    #[inline]
    pub(crate) fn note_own(&mut self, id: NodeId, damage: style::selector_parser::RestyleDamage) {
        if !self.enabled {
            return;
        }
        let at = slot(id);
        let (word, bit) = (at / 64, 1u64 << (at % 64));
        if self.own_bits.len() <= word {
            self.own_bits.resize(word + 1, 0);
        }
        if self.own_bits[word] & bit == 0 {
            self.own_bits[word] |= bit;
            self.own.push(id);
        }
        // [fork] REPAINT, REBUILD_STACKING_CONTEXT and RECALCULATE_OVERFLOW (0b0111) are what a restyle of transform or
        // opacity gives; anything above (layout, construction, `CONTENT_DAMAGE`) changed the element's paint.
        if damage.bits() & !0b0111 != 0 {
            if self.content_bits.len() <= word {
                self.content_bits.resize(word + 1, 0);
            }
            self.content_bits[word] |= bit;
        }
    }

    #[inline]
    fn is_content(&self, id: NodeId) -> bool {
        let at = slot(id);
        self.content_bits.get(at / 64).is_some_and(|w| w & (1u64 << (at % 64)) != 0)
    }

    #[inline]
    fn is_own(&self, id: NodeId) -> bool {
        let at = slot(id);
        self.own_bits.get(at / 64).is_some_and(|w| w & (1u64 << (at % 64)) != 0)
    }

    fn clear_own(&mut self) {
        for id in self.own.drain(..) {
            let at = slot(id);
            if let Some(w) = self.own_bits.get_mut(at / 64) {
                *w = 0;
            }
            if let Some(w) = self.content_bits.get_mut(at / 64) {
                *w = 0;
            }
        }
    }

    /// [fork] The layer `root` is the root of (its index), if it is one.
    #[inline]
    fn layer_index(&self, root: NodeId) -> Option<usize> {
        lookup(&self.layer_slots, root)
    }

    /// [fork] The layer whose root is `root` must paint its texture again; `at` (in the root's space) changed.
    fn layer_content(&mut self, root: NodeId, at: Rect) {
        if let Some(i) = self.layer_index(root) {
            let d = &mut self.layers[i].damage;
            d.changed = if d.content { d.changed.union(at) } else { at };
            d.content = true;
        }
    }
}

impl BaseDocument {
    /// Start (or stop) recording paint damage; the next paint repaints the whole window.
    pub fn track_paint_damage(&mut self, enabled: bool) {
        let state = &mut self.paint_damage;
        state.enabled = enabled;
        state.rects.clear();
        state.measured = false;
        state.clear_own();
        state.viewport = None;
        state.pending = if enabled { PaintDamage::Full } else { PaintDamage::None };
        // [fork] Every layer's texture with the document.
        for layer in &mut state.layers {
            layer.damage.content = true;
            layer.damage.changed = layer.damage.bounds;
        }
    }

    /// [fork] The elements an embedder may composite as layers of their own, outermost first or in any order (an
    /// element under another's layer belongs to the outer one). Each layer's elements are measured in its root's space
    /// from the next measurement on and damage the layer, not the document ([`Self::take_layer_damage`]); a new layer
    /// starts damaged. Answers whether the set changed.
    pub fn set_compositor_layers(&mut self, roots: &[NodeId]) -> bool {
        let state = &mut self.paint_damage;
        if state.layers.len() == roots.len() && state.layers.iter().zip(roots).all(|(l, r)| l.root == *r) {
            return false;
        }
        let mut old: Vec<LayerState> = std::mem::take(&mut state.layers);
        state.layer_slots.clear();
        for (index, &root) in roots.iter().enumerate() {
            let layer = match old.iter().position(|l| l.root == root) {
                Some(at) => old.swap_remove(at),
                None => LayerState {
                    root,
                    style: None,
                    damage: LayerDamage { root, content: true, restyled: false, bounds: Rect::ZERO, changed: EVERYWHERE, opacity_safe: false },
                },
            };
            state.layers.push(layer);
            store(&mut state.layer_slots, root, index);
        }
        state.layers_changed = true;
        true
    }

    /// [fork] What changed in each compositor layer since the last call, in the order they were set, after a
    /// measurement (the document must be resolved); the document's own damage stays pending for
    /// [`Self::take_paint_damage`]. Each layer's `content` and `restyled` are cleared.
    pub fn take_layer_damage(&mut self) -> Vec<LayerDamage> {
        if !self.paint_damage.enabled {
            return Vec::new();
        }
        self.measure_paint_damage();
        self.paint_damage
            .layers
            .iter_mut()
            .map(|l| {
                let damage = l.damage.clone();
                l.damage.content = false;
                l.damage.restyled = false;
                damage
            })
            .collect()
    }

    /// [fork] The document's damage pending for the next [`Self::take_paint_damage`], as last measured (a measurement
    /// since, such as [`Self::take_layer_damage`]'s, brings it up to date): whether the window outside the compositor
    /// layers changed.
    pub fn pending_paint_damage(&self) -> &PaintDamage {
        &self.paint_damage.pending
    }

    /// [fork] Damage `rect` of the window (device px) for the next paint: a change the document cannot see (a layer an
    /// embedder painted from a texture now painted in place, or the reverse).
    pub fn damage_region(&mut self, rect: Rect) {
        if !self.paint_damage.enabled {
            return;
        }
        let (vw, vh) = self.viewport.window_size;
        self.paint_damage.pending.add(rect);
        self.paint_damage.pending.normalize(vw as f64, vh as f64);
    }

    /// The damage since the last call (what to repaint now), cleared. The document must be
    /// resolved (a host resolves, then takes the damage, then paints it).
    pub fn take_paint_damage(&mut self) -> PaintDamage {
        if !self.paint_damage.enabled {
            return PaintDamage::Full;
        }
        self.measure_paint_damage();
        std::mem::take(&mut self.paint_damage.pending)
    }

    /// Mark the whole window damaged (a host changed something the document cannot see).
    pub fn damage_everything(&mut self) {
        self.paint_damage.pending = PaintDamage::Full;
    }

    /// Compare every element's screen rectangle with the last paint's and add what changed
    /// to the pending damage. Measures nothing when no element carries damage of its own and
    /// the viewport is the same (nothing on screen can have moved).
    pub(crate) fn measure_paint_damage(&mut self) {
        if !self.paint_damage.enabled {
            return;
        }
        let scale = self.viewport.scale_f64();
        let (vw, vh) = self.viewport.window_size;
        let scroll = self.viewport_scroll();
        let viewport = (vw, vh, scale.to_bits(), scroll.x.to_bits(), scroll.y.to_bits());
        let viewport_changed = self.paint_damage.viewport != Some(viewport);
        // [fork] A changed set of compositor layers moves elements between the window and the layers.
        if self.paint_damage.own.is_empty() && !viewport_changed && self.paint_damage.measured && !self.paint_damage.layers_changed {
            return;
        }
        if self.try_root_element().is_none() {
            return;
        }
        // [fork] Compositor layers: when every element damaged by its own change is a layer's root restyled in transform
        // or opacity alone, nothing moved on the window but those roots, which the embedder composites (their elements
        // are measured in their own space, the document's elements do not depend on them, and no layout ran for it):
        // the walk is skipped. A layer's motion then costs no pass over the tree.
        if self.paint_damage.measured && !viewport_changed && !self.paint_damage.layers_changed && !self.paint_damage.layers.is_empty() {
            let state = &self.paint_damage;
            let restyled: Option<Vec<(usize, ServoArc<ComputedValues>)>> = state
                .own
                .iter()
                .map(|&id| {
                    let index = state.layer_index(id).filter(|_| !state.is_content(id))?;
                    let style = self.nodes.get(id)?.primary_styles().map(|s| (*s).clone())?;
                    let old = state.layers[index].style.as_ref()?;
                    composite_only_change(old, &style).then_some((index, style))
                })
                .collect();
            if let Some(restyled) = restyled {
                for (index, style) in restyled {
                    self.paint_damage.layers[index].style = Some(style);
                }
                self.paint_damage.clear_own();
                return;
            }
        }
        // A `::before`/`::after` (an anonymous node) damaged by its own change, such as its background image
        // arriving, is measured as its element: the pass below measures elements only, so a pseudo-element's own
        // damage repainted nothing (static plates drawn on `::before` never appeared on a phone).
        let anonymous: Vec<NodeId> = self.paint_damage.own.iter().copied().filter(|id| self.nodes.get(*id).is_some_and(|n| !n.is_element())).collect();
        for id in anonymous {
            let mut at = self.nodes[id].parent;
            while let Some(p) = at {
                if self.nodes[p].is_element() {
                    self.paint_damage.note_own(p, crate::layout::damage::CONTENT_DAMAGE);
                    break;
                }
                at = self.nodes[p].parent;
            }
        }
        // [fork] Inline content (a span, its text, an inline-block) damaged by its own change damages the inline root
        // that lays it out, which paints its text: a span has no box of its own to measure, and text after a changed
        // inline moves inside the root's unchanged box. The root's rect takes in its line boxes' ink (`painted_box`),
        // so its old and new rects hold the old and the new text. Was: only the span's own rect, empty, so a span's
        // text change was not repainted (the pin damage-span-text). Up through inline-level boxes: an inline-block's
        // root is inline content of an outer one.
        let own: Vec<NodeId> = self.paint_damage.own.clone();
        for id in own {
            let mut at = Some(id);
            while let Some(n) = at.and_then(|a| self.nodes.get(a)) {
                if n.id != id && n.flags.is_inline_root() {
                    self.paint_damage.note_own(n.id, crate::layout::damage::CONTENT_DAMAGE);
                }
                let inline = n.display_style().is_some_and(|d| d.is_contents() || d.outside() == style::values::specified::box_::DisplayOutside::Inline);
                if !inline {
                    break;
                }
                at = n.parent;
            }
        }

        let mut next = std::mem::take(&mut self.paint_damage.next);
        let mut affines = std::mem::take(&mut self.paint_damage.affines);
        let mut reach = std::mem::take(&mut self.paint_damage.reach);
        // [fork] Compositor layers: each element's layer and, in one, its transform to the root's space.
        let mut layer_of = std::mem::take(&mut self.paint_damage.layer_of);
        let mut local = std::mem::take(&mut self.paint_damage.local);
        let hoisted = if self.paint_damage.layers.is_empty() { Vec::new() } else { self.hoisted_boxes() };
        next.clear();
        affines.clear();
        reach.clear();
        layer_of.clear();
        local.clear();
        let layered = !self.paint_damage.layers.is_empty();
        // Each layer's bounds and whether anything of it paints outside its root's border box, measured afresh.
        let mut bounds: Vec<Rect> = vec![Rect::ZERO; self.paint_damage.layers.len()];
        let mut outside: Vec<bool> = vec![false; self.paint_damage.layers.len()];
        let trace = std::env::var_os("BLITZ_DAMAGE_TRACE").is_some();
        // BLITZ_LEGACY_RESOLVE=1: a filtered element with damage of its own makes the whole window damaged, as before
        // filters had a reach.
        let legacy = crate::util::legacy_resolve();
        let unbounded = legacy
            && self.paint_damage.own.iter().any(|id| self.nodes.get(*id).and_then(|n| n.primary_styles()).is_some_and(|s| !s.get_effects().filter.0.is_empty()));
        let whole = viewport_changed || !self.paint_damage.measured || unbounded;
        let mut damage = if whole { PaintDamage::Full } else { std::mem::take(&mut self.paint_damage.pending) };

        for (id, node) in self.nodes.iter() {
            // [fork] Anonymous boxes too (a `::before`/`::after`, a wrapper): they are laid out and painted, placed and
            // transformed on their own, and a pseudo-element can stand far from its element's box.
            if !(node.is_element() || node.is_anonymous()) || !node.flags.is_in_document() {
                continue;
            }
            // [fork] An element a compositor layer's root paints is measured in the root's space and damages the layer.
            let layer = if layered { self.layer_root_of(id, &hoisted, &mut layer_of) } else { None };
            if let Some(index) = layer {
                let root = self.paint_damage.layers[index].root;
                let to_root = self.layer_affine(id, root, scale, &hoisted, &mut local);
                let inherited = self.inherited_filter_reach(id, scale, scroll, &mut affines, &mut reach);
                let own_ink = ink_outset(node) + filter_reach(node);
                let border_box = painted_box(node, scale);
                let new = to_root.transform_rect_bbox(border_box.inflate(own_ink * scale, own_ink * scale)).inflate(inherited, inherited);
                bounds[index] = if bounds[index] == Rect::ZERO { new } else { bounds[index].union(new) };
                if id != root && !outside[index] {
                    // What it paints, less the pixel kept for antialiasing, against the root's border box.
                    let reach = ((own_ink - 1.0).max(0.0)) * scale;
                    let painted = to_root.transform_rect_bbox(border_box.inflate(reach, reach));
                    let root_size = self.nodes[root].final_layout().size;
                    let root_box = Rect::new(0.0, 0.0, root_size.width as f64 * scale, root_size.height as f64 * scale);
                    if !root_box.inflate(0.5, 0.5).contains_rect(painted) {
                        outside[index] = true;
                    }
                }
                store(&mut next, id, Rec { rect: new, layer: Some(root) });
                // The root's style, kept to weigh its next restyle (a whole pass repaints the layer anyway).
                let root_style = (id == root).then(|| node.primary_styles().map(|s| (*s).clone()));
                if whole {
                    if let Some(style) = root_style {
                        self.paint_damage.layers[index].style = style;
                    }
                    continue;
                }
                match lookup(&self.paint_damage.rects, id) {
                    // New, or moved from the window or another layer: the window loses it, this layer gains it.
                    None => self.paint_damage.layer_content(root, new),
                    Some(old) if old.layer != Some(root) => {
                        match old.layer {
                            None => damage.add(old.rect),
                            Some(other) => self.paint_damage.layer_content(other, old.rect),
                        }
                        self.paint_damage.layer_content(root, new);
                    }
                    Some(old) if old.rect != new => {
                        if trace {
                            eprintln!("damage moved in layer {root:?}: {id:?} {} {:?} -> {new:?}", element_name(node), old.rect);
                        }
                        self.paint_damage.layer_content(root, old.rect.union(new));
                    }
                    // The root's own change is weighed below (its transform or opacity alone damages nothing).
                    Some(_) if id != root && self.paint_damage.is_own(id) => {
                        if trace {
                            eprintln!("damage in layer {root:?}: {id:?} {}", element_name(node));
                        }
                        self.paint_damage.layer_content(root, new);
                    }
                    Some(_) => {}
                }
                if let Some(style) = root_style {
                    if self.paint_damage.is_own(id) {
                        let composite_only = !self.paint_damage.is_content(id)
                            && match (&self.paint_damage.layers[index].style, &style) {
                                (Some(old), Some(new)) => composite_only_change(old, new),
                                _ => false,
                            };
                        if !composite_only {
                            if trace {
                                eprintln!("damage: layer root {id:?} {} restyled", element_name(node));
                            }
                            self.paint_damage.layer_content(root, EVERYWHERE);
                            self.paint_damage.layers[index].damage.restyled = true;
                        }
                    }
                    self.paint_damage.layers[index].style = style;
                }
                continue;
            }
            let affine = self.screen_affine(id, scale, scroll, &mut affines);
            let inherited = self.inherited_filter_reach(id, scale, scroll, &mut affines, &mut reach);
            let outset = (ink_outset(node) + filter_reach(node)) * scale;
            // [fork] With its inline content where that reaches past its box.
            let local = painted_box(node, scale).inflate(outset, outset);
            let new = affine.transform_rect_bbox(local).inflate(inherited, inherited);
            store(&mut next, id, Rec { rect: new, layer: None });
            if whole {
                continue;
            }
            match lookup(&self.paint_damage.rects, id) {
                None => damage.add(new),
                // [fork] Moved out of a compositor layer into the window: the layer loses it, the window gains it.
                Some(old) if old.layer.is_some() => {
                    if let Some(root) = old.layer {
                        self.paint_damage.layer_content(root, old.rect);
                    }
                    damage.add(new);
                }
                Some(Rec { rect: old, .. }) if old != new => {
                    // BLITZ_DAMAGE_TRACE: an element that moved or resized (both rectangles damaged).
                    if trace {
                        eprintln!("damage moved: {id:?} {} {old:?} -> {new:?}", element_name(node));
                    }
                    damage.add(old);
                    damage.add(new);
                }
                Some(Rec { rect: old, .. }) if self.paint_damage.is_own(id) => {
                    if trace {
                        eprintln!("damage: {id:?} {} rect {new:?}", element_name(node));
                    }
                    damage.add(old.union(new));
                }
                Some(_) => {}
            }
        }
        if !whole {
            // Gone since the last paint.
            // [fork] From a compositor layer: the layer repaints.
            let gone: Vec<Rec> = self.paint_damage.rects.iter().flatten().filter(|(id, _)| lookup(&next, *id).is_none()).map(|(_, rec)| *rec).collect();
            for rec in gone {
                match rec.layer {
                    None => damage.add(rec.rect),
                    Some(root) => self.paint_damage.layer_content(root, rec.rect),
                }
            }
            damage.normalize(vw as f64, vh as f64);
        }
        // [fork] Each layer's bounds, whether a texture of it composited at an opacity under 1 is its paint, and on the
        // first measurement or a new viewport, a new texture.
        for (index, layer) in self.paint_damage.layers.iter_mut().enumerate() {
            let root = &self.nodes[layer.root];
            // An opacity group holds the root's whole rendering (blitz-paint render.rs); a filtered root's effect layer
            // leaves out its outline and outer shadow and clips its overflow to its border box (grown by the filter).
            let opacity_safe = root.primary_styles().is_some_and(|style| {
                if style.get_effects().filter.0.is_empty() {
                    return true;
                }
                let outline = !style.get_outline().outline_style.none_or_hidden() && style.get_outline().outline_width.0.to_f32_px() > 0.0;
                let shadow = style.get_effects().box_shadow.0.iter().any(|s| !s.inset);
                let _ = outside[index];
                !outline && !shadow
            });
            layer.damage.bounds = bounds[index];
            layer.damage.opacity_safe = opacity_safe;
            if whole {
                layer.damage.content = true;
                layer.damage.changed = bounds[index];
            }
            // All of it, at most.
            if layer.damage.content {
                layer.damage.changed = layer.damage.changed.intersect(bounds[index]);
            }
        }
        self.paint_damage.layer_of = layer_of;
        self.paint_damage.local = local;
        self.paint_damage.layers_changed = false;
        if trace {
            eprintln!(
                "damage: viewport changed {viewport_changed}, first {}, {} own, {damage:?}",
                !self.paint_damage.measured,
                self.paint_damage.own.len()
            );
        }

        let state = &mut self.paint_damage;
        state.pending = damage;
        state.next = std::mem::replace(&mut state.rects, next);
        state.affines = affines;
        state.reach = reach;
        state.measured = true;
        state.viewport = Some(viewport);
        state.clear_own();
    }

    /// [fork] Damage the element's last painted rectangle (a change the resolve does not see: an editing caret
    /// moved inside it). Nothing before the first frame records it (that frame is whole anyway).
    pub(crate) fn damage_element(&mut self, id: NodeId) {
        if !self.paint_damage.enabled {
            return;
        }
        match lookup(&self.paint_damage.rects, id) {
            // [fork] Measured in a compositor layer: the layer repaints.
            Some(Rec { rect, layer: Some(root) }) => self.paint_damage.layer_content(root, rect),
            Some(Rec { rect, layer: None }) => {
                let (vw, vh) = self.viewport.window_size;
                self.paint_damage.pending.add(rect);
                self.paint_damage.pending.normalize(vw as f64, vh as f64);
            }
            None => {}
        }
    }

    /// [fork] The elements with a CSS animation or transition of `transform`, `translate`, `rotate`, `scale` or
    /// `opacity` that is pending, running or paused (not finished or canceled): what a browser composites while it runs.
    pub fn composite_animated_elements(&self) -> Vec<NodeId> {
        use style::properties::{LonghandId, PropertyDeclarationId};
        use style::animation::AnimationState;
        const COMPOSITED: [LonghandId; 5] = [LonghandId::Transform, LonghandId::Translate, LonghandId::Rotate, LonghandId::Scale, LonghandId::Opacity];
        let live = |state: &AnimationState| matches!(state, AnimationState::Pending | AnimationState::Running | AnimationState::Paused(_));
        let sets = self.animations.sets.read();
        let mut out: Vec<NodeId> = sets
            .iter()
            .filter(|(key, set)| {
                key.pseudo_element.is_none()
                    && (set.animations.iter().any(|a| live(&a.state) && COMPOSITED.iter().any(|p| a.properties_changed().contains(PropertyDeclarationId::Longhand(*p))))
                        || set.transitions.iter().any(|t| live(&t.state) && COMPOSITED.iter().any(|p| t.property_animation.property_id() == PropertyDeclarationId::Longhand(*p))))
            })
            .map(|(key, _)| NodeId::from_u64(key.node.0 as u64))
            .filter(|id| self.nodes.contains_key(*id))
            .collect();
        out.sort_by_key(|id| id.as_u64());
        out
    }

    /// [fork] The elements a compositor may draw as layers of their own, as Chrome promotes them: `will-change:
    /// transform` or `opacity`, a CSS animation or transition of either ([`Self::composite_animated_elements`]), or
    /// `promote` (an embedder's own reason). Each must be laid out and painted by blitz-paint as a stacking context (so
    /// its descendants all paint inside it), not the root element, blend with nothing behind it (no `mix-blend-mode`, no
    /// `backdrop-filter`) and not be inside a drawable canvas (the page draws those). Only the outermost of nested ones
    /// is listed (a layer's elements are those whose containing-block chain reaches its root). In tree order.
    pub fn compositor_layer_candidates(&self, promote: &dyn Fn(&crate::Node) -> bool) -> Vec<NodeId> {
        use style::values::specified::box_::WillChangeBits;
        let animated = self.composite_animated_elements();
        let root_element = self.try_root_element().map(|n| n.id);
        let mut found: Vec<NodeId> = Vec::new();
        let mut stack: Vec<NodeId> = root_element.into_iter().collect();
        while let Some(id) = stack.pop() {
            let Some(node) = self.nodes.get(id) else { continue };
            // `display: none` ends the walk; `display: contents` does not (no box of its own, but its children have
            // theirs, and Taffy's display calls both None).
            if !node.is_element() || node.primary_styles().is_none_or(|s| s.clone_display().is_none()) {
                continue;
            }
            // A drawable canvas paints none of its descendants.
            if node.is_drawable_canvas() {
                continue;
            }
            for &child in node.children.iter().rev() {
                stack.push(child);
            }
            if Some(id) == root_element {
                continue;
            }
            let Some(style) = node.primary_styles() else { continue };
            let will = style.get_box().will_change.bits;
            let wanted = will.intersects(WillChangeBits::TRANSFORM | WillChangeBits::OPACITY) || animated.binary_search_by_key(&id.as_u64(), |n| n.as_u64()).is_ok() || promote(node);
            if !wanted || node.stacking_context.is_none() {
                continue;
            }
            let effects = style.get_effects();
            if effects.mix_blend_mode != style::computed_values::mix_blend_mode::T::Normal || !effects.backdrop_filter.0.is_empty() {
                continue;
            }
            found.push(id);
        }
        // The outermost only: none with another on its paint-parent chain (the stacking context a z-indexed box is lifted
        // to, else its containing block).
        let set: std::collections::HashSet<NodeId> = found.iter().copied().collect();
        let hoisted = if found.len() > 1 { self.hoisted_boxes() } else { Vec::new() };
        found.retain(|&id| {
            let mut at = self.paint_parent(id, &hoisted);
            while let Some(parent) = at {
                if set.contains(&parent) {
                    return false;
                }
                at = self.paint_parent(parent, &hoisted);
            }
            true
        });
        found
    }

    /// [fork] Every box a stacking context paints though it is not its containing block (the z-indexed boxes lifted to
    /// it: `StackingContext::children`), with that context and the box's offset from it, by slot.
    fn hoisted_boxes(&self) -> Vec<Option<(NodeId, Hoisted)>> {
        let mut out = Vec::new();
        for (id, node) in self.nodes.iter() {
            let Some(context) = node.stacking_context.as_ref() else { continue };
            for child in context.children.iter() {
                if self.nodes.contains_key(child.node_id) {
                    let p = child.position(&self.nodes, id);
                    store(&mut out, child.node_id, (id, (p.x, p.y)));
                }
            }
        }
        out
    }

    /// [fork] The box blitz-paint paints `id` from: the stacking context it is lifted to, else its containing block.
    fn paint_parent(&self, id: NodeId, hoisted: &[Option<(NodeId, Hoisted)>]) -> Option<NodeId> {
        match lookup(hoisted, id) {
            Some((context, _)) => Some(context),
            None => self.nodes.get(id)?.containing_block().filter(|cb| self.nodes.contains_key(*cb)),
        }
    }

    /// [fork] The compositor layer `id` paints in (its index in the layers set): the nearest layer root on its
    /// paint-parent chain, itself included (blitz-paint paints a box from the stacking context it is lifted to, else from
    /// its containing block). Memoised for the pass.
    fn layer_root_of(&self, id: NodeId, hoisted: &[Option<(NodeId, Hoisted)>], memo: &mut Vec<Option<(NodeId, Option<usize>)>>) -> Option<usize> {
        if let Some(found) = lookup(memo, id) {
            return found;
        }
        let found = match self.paint_damage.layer_index(id) {
            Some(index) => Some(index),
            None => match self.paint_parent(id, hoisted) {
                Some(parent) => self.layer_root_of(parent, hoisted, memo),
                None => None,
            },
        };
        store(memo, id, found);
        found
    }

    /// [fork] The transform from a layer member's border-box space to its layer root's (device px), as blitz-paint
    /// paints it: from the stacking context it is lifted to (less that context's scroll, plus the box's offset from it),
    /// else from its containing block (less its scroll); then its own offset and transform. It stops at the root, whose
    /// own offset and transform the layer's compositing applies.
    fn layer_affine(&self, id: NodeId, root: NodeId, scale: f64, hoisted: &[Option<(NodeId, Hoisted)>], memo: &mut Vec<Option<(NodeId, Affine)>>) -> Affine {
        if id == root {
            return Affine::IDENTITY;
        }
        if let Some(a) = lookup(memo, id) {
            return a;
        }
        let node = &self.nodes[id];
        let parent = match lookup(hoisted, id) {
            Some((context, (x, y))) => {
                let context_affine = self.layer_affine(context, root, scale, hoisted, memo);
                let s = self.nodes[context].scroll_offset();
                context_affine * Affine::translate((-s.x * scale, -s.y * scale)) * Affine::translate((f64::from(x) * scale, f64::from(y) * scale))
            }
            None => match node.containing_block() {
                Some(cb) if self.nodes.contains_key(cb) => {
                    let cb_affine = self.layer_affine(cb, root, scale, hoisted, memo);
                    let s = self.nodes[cb].scroll_offset();
                    cb_affine * Affine::translate((-s.x * scale, -s.y * scale))
                }
                _ => Affine::IDENTITY,
            },
        };
        let location = node.final_layout().location;
        let mut affine = parent * Affine::translate((location.x as f64 * scale, location.y as f64 * scale));
        if let Some(t) = node.transform().as_deref() {
            affine *= *t;
        }
        store(memo, id, affine);
        affine
    }

    /// The transform from `id`'s border-box coordinates (device pixels) to the window's, as
    /// blitz-paint draws it: its containing block's, less that block's scroll, then its own
    /// offset and transform. Memoised in `memo` for the pass.
    fn screen_affine(&self, id: NodeId, scale: f64, scroll: crate::Point<f64>, memo: &mut Vec<Option<(NodeId, Affine)>>) -> Affine {
        if let Some(a) = lookup(memo, id) {
            return a;
        }
        let node = &self.nodes[id];
        let parent = match node.containing_block() {
            Some(cb) if self.nodes.contains_key(cb) => {
                let cb_affine = self.screen_affine(cb, scale, scroll, memo);
                let s = self.nodes[cb].scroll_offset();
                // [fork] A fixed box placed by the root element stands against the viewport: the window's scroll is
                // taken back off, as blitz-paint draws it (and `hoisted_child_position`). Was: measured where it would be
                // if it scrolled, so after the window scrolled its damage missed it (the pin damage-fixed-scrolled).
                let fixed = node.taffy_position() == taffy::Position::Fixed && self.nodes[cb].is_root_element();
                let viewport = if fixed { Affine::translate((scroll.x * scale, scroll.y * scale)) } else { Affine::IDENTITY };
                cb_affine * Affine::translate((-s.x * scale, -s.y * scale)) * viewport
            }
            _ => Affine::translate((-scroll.x * scale, -scroll.y * scale)),
        };
        let location = node.final_layout().location;
        let mut affine = parent * Affine::translate((location.x as f64 * scale, location.y as f64 * scale));
        if let Some(t) = node.transform().as_deref() {
            affine *= *t;
        }
        store(memo, id, affine);
        affine
    }

    /// How far (device px) the filters of `id`'s ancestors spread its pixels: a blurred or
    /// drop-shadowed element's whole subtree is drawn into its filter's layer, so a change
    /// to a descendant changes the pixels around it that far out. Memoised for the pass.
    fn inherited_filter_reach(
        &self,
        id: NodeId,
        scale: f64,
        scroll: crate::Point<f64>,
        affines: &mut Vec<Option<(NodeId, Affine)>>,
        memo: &mut Vec<Option<(NodeId, f64)>>,
    ) -> f64 {
        if let Some(r) = lookup(memo, id) {
            return r;
        }
        let reach = match self.nodes[id].parent {
            Some(parent) if self.nodes.get(parent).is_some_and(|p| p.is_element()) => {
                let own = filter_reach(&self.nodes[parent]);
                let own = if own > 0.0 {
                    // In the filtered element's space: through its transform's scale.
                    let a = self.screen_affine(parent, scale, scroll, affines).as_coeffs();
                    own * scale * a[0].hypot(a[1]).max(a[2].hypot(a[3]))
                } else {
                    0.0
                };
                own + self.inherited_filter_reach(parent, scale, scroll, affines, memo)
            }
            _ => 0.0,
        };
        store(memo, id, reach);
        reach
    }
}

/// [fork] Whether a compositor layer root's style changed from `old` to `new` in its transform (`transform`,
/// `translate`, `rotate`, `scale`, `transform-origin`) or `opacity` and in nothing else: its texture holds. A change
/// that starts or ends its stacking context (`opacity` to or from 1) or a transform (none to some) is more than that.
pub(crate) fn composite_only_change(old: &ComputedValues, new: &ComputedValues) -> bool {
    if std::ptr::eq(old, new) {
        return false;
    }
    macro_rules! same {
        ($($get:ident),*) => { $( (std::ptr::eq(old.$get(), new.$get()) || old.$get() == new.$get()) )&&* };
    }
    if !same!(
        get_background, get_border, get_column, get_counters, get_font, get_inherited_box, get_inherited_svg,
        get_inherited_table, get_inherited_text, get_inherited_ui, get_list, get_margin, get_outline, get_padding,
        get_position, get_svg, get_table, get_text, get_ui
    ) {
        return false;
    }
    if old.custom_properties() != new.custom_properties() || old.writing_mode != new.writing_mode || old.effective_zoom != new.effective_zoom {
        return false;
    }
    if old.guarantees_stacking_context() != new.guarantees_stacking_context()
        || old.get_box().has_transform_or_perspective() != new.get_box().has_transform_or_perspective()
    {
        return false;
    }
    let (ob, nb) = (old.get_box(), new.get_box());
    let transformed = ob.transform != nb.transform || ob.translate != nb.translate || ob.rotate != nb.rotate || ob.scale != nb.scale || ob.transform_origin != nb.transform_origin;
    if !std::ptr::eq(ob, nb) {
        let mut b = ob.clone();
        b.transform = nb.transform.clone();
        b.translate = nb.translate.clone();
        b.rotate = nb.rotate.clone();
        b.scale = nb.scale.clone();
        b.transform_origin = nb.transform_origin.clone();
        if b != *nb {
            return false;
        }
    }
    let (oe, ne) = (old.get_effects(), new.get_effects());
    let faded = oe.opacity != ne.opacity;
    if !std::ptr::eq(oe, ne) {
        let mut e = oe.clone();
        e.opacity = ne.opacity;
        if e != *ne {
            return false;
        }
    }
    transformed || faded
}

/// BLITZ_DAMAGE_TRACE's name for an element.
fn element_name(node: &crate::Node) -> String {
    node.element_data()
        .map(|e| format!("<{} id={:?} class={:?}>", e.name.local, e.id.as_ref().map(|a| a.to_string()), e.attr(crate::local_name!("class"))))
        .unwrap_or_default()
}

/// [fork] Where a box paints in its own border-box space (device px), before its shadows and outline: its border box,
/// and the line boxes of the inline content it lays out where they reach past it (a `nowrap` line, a negative indent),
/// grown by half the font size for glyphs that overhang their advance (italics, accents), unless the box clips its
/// overflow. Was: the border box alone, so a change to text past its block's box left its old image (the pin
/// damage-inline-overflow), and a compositor layer's texture left that text out (layers-inline-overflow).
pub fn painted_box(node: &crate::Node, scale: f64) -> Rect {
    let layout = node.final_layout();
    let border_box = Rect::new(0.0, 0.0, layout.size.width as f64 * scale, layout.size.height as f64 * scale);
    let Some(text) = node.element_data().and_then(|e| e.inline_layout_data.as_deref()) else { return border_box };
    if !node.flags.is_inline_root() {
        return border_box;
    }
    if let Some(style) = node.primary_styles() {
        let b = style.get_box();
        if !matches!(b.overflow_x, style::values::computed::Overflow::Visible) || !matches!(b.overflow_y, style::values::computed::Overflow::Visible) {
            return border_box;
        }
    }
    let (mut x0, mut x1) = (f64::MAX, f64::MIN);
    for line in text.layout.lines() {
        let m = line.metrics();
        x0 = x0.min(m.offset as f64);
        x1 = x1.max((m.offset + m.advance) as f64);
    }
    if x0 > x1 {
        return border_box;
    }
    let left = (layout.padding.left + layout.border.left) as f64 * scale;
    let top = (layout.padding.top + layout.border.top + text.block_offset) as f64 * scale;
    let lines = Rect::new(left + x0, top, left + x1, top + text.layout.height() as f64);
    // [fork] With the glyphs' own ink (`text_ink`), measured once per layout. Was: the line boxes grown by half the
    // inline root's font size on every side, which cut the overhang of a larger font inside it (the guard
    // layers-glyph-overhang: a 160px italic f in a 12px block) and damaged half an em around every text change.
    match text.ink.or_else(|| text_ink(node, &text.layout, scale)) {
        Some(ink) => border_box.union(lines).union(ink + kurbo::Vec2::new(left, top)),
        None => border_box.union(lines),
    }
}

/// [fork] Where `layout` (an inline root's text, in device px) paints, in its own space: each glyph's outline bounds
/// (the font's, at the run's size and variation; a synthetic italic's slant and bold added), each run's em box (its
/// inline background), and around decorated runs (`text-decoration`, which an ancestor's propagates) and a span's
/// text shadow, as far as those reach. `None` without glyphs.
pub(crate) fn text_ink(root: &crate::Node, layout: &parley::Layout<crate::node::TextBrush>, scale: f64) -> Option<Rect> {
    use skrifa::MetadataProvider as _;
    let decorated = |node: &crate::Node| node.primary_styles().is_some_and(|s| !s.get_text().text_decoration_line.is_empty() && !s.clone_display().is_contents());
    // A decoration of the root's or an ancestor's reaches every run.
    let mut all_decorated = false;
    let mut at = Some(root.id);
    while let Some(id) = at {
        let node = root.with(id);
        if decorated(node) {
            all_decorated = true;
            break;
        }
        at = node.parent;
    }
    let mut ink: Option<Rect> = None;
    let mut add = |r: Rect| ink = Some(ink.map_or(r, |i| i.union(r)));
    let mut coords: Vec<skrifa::raw::types::F2Dot14> = Vec::new();
    for line in layout.lines() {
        for item in line.items() {
            let parley::PositionedLayoutItem::GlyphRun(glyph_run) = item else { continue };
            let run = glyph_run.run();
            let size = run.font_size() as f64;
            let baseline = glyph_run.baseline() as f64;
            let (x0, x1) = (glyph_run.offset() as f64, (glyph_run.offset() + glyph_run.advance()) as f64);
            let metrics = run.font_metrics();
            // The em box, which an inline background fills.
            add(Rect::new(x0, baseline - metrics.ascent as f64, x1, baseline + metrics.descent as f64));
            // The span's decorations (its own, or an ancestor's up to the root) and its text shadow.
            let span = root.with(glyph_run.style().brush.id);
            let mut span_decorated = all_decorated;
            let mut at = Some(span.id);
            while !span_decorated && let Some(id) = at && id != root.id {
                let node = root.with(id);
                span_decorated = decorated(node);
                at = node.parent;
            }
            if span_decorated {
                // Over- and underlines from the em box's top to well below the baseline, with their thickness.
                add(Rect::new(x0, baseline - 1.5 * size, x1, baseline + size));
            }
            let shadow = span.primary_styles().map_or(0.0, |s| {
                s.get_inherited_text().text_shadow.0.iter().map(|t| (t.horizontal.px().abs().max(t.vertical.px().abs()) + t.blur.px()) as f64).fold(0.0, f64::max)
            }) * scale;
            // Each glyph's outline bounds.
            let font = run.font();
            let Ok(font_ref) = skrifa::FontRef::from_index(font.data.as_ref(), font.index) else {
                // Unreadable: the em box grown by half of it, as before.
                add(Rect::new(x0, baseline - size, x1, baseline + size * 0.5).inflate(size * 0.5 + shadow, size * 0.5 + shadow));
                continue;
            };
            coords.clear();
            coords.extend(run.normalized_coords().iter().map(|c| skrifa::raw::types::F2Dot14::from_bits(c.to_bits())));
            let glyph_metrics = font_ref.glyph_metrics(skrifa::instance::Size::new(size as f32), skrifa::instance::LocationRef::new(&coords));
            let synthesis = run.synthesis();
            let slant = synthesis.skew().map_or(0.0, |a| (a as f64).to_radians().tan().abs());
            let bold = if synthesis.embolden() { size * 0.05 } else { 0.0 };
            let mut glyphs: Option<Rect> = None;
            for glyph in glyph_run.positioned_glyphs() {
                let Some(b) = glyph_metrics.bounds(skrifa::GlyphId::new(glyph.id)) else { continue };
                if b.x_max <= b.x_min || b.y_max <= b.y_min {
                    continue;
                }
                let (gx, gy) = (glyph.x as f64, glyph.y as f64);
                let reach = slant * (b.y_max as f64).abs().max((b.y_min as f64).abs()) + bold;
                let r = Rect::new(gx + b.x_min as f64 - reach, gy - b.y_max as f64 - bold, gx + b.x_max as f64 + reach, gy - b.y_min as f64 + bold);
                glyphs = Some(glyphs.map_or(r, |g| g.union(r)));
            }
            if let Some(g) = glyphs {
                // Hinting and antialiasing: a pixel more.
                add(g.inflate(1.0 + shadow, 1.0 + shadow));
            }
        }
    }
    ink
}

/// [fork] Where a run of filled glyphs paints, in the run's own space: each glyph's outline bounds (the font's, at `size`
/// and the variation `coords`) at its origin, and a pixel for hinting and antialiasing. `None` when the outlines do not
/// say (a font that cannot be read, or with colour or bitmap glyphs), or nothing is drawn.
pub fn glyph_run_ink(font: &[u8], index: u32, size: f32, coords: &[i16], glyphs: impl Iterator<Item = (u32, f32, f32)>) -> Option<Rect> {
    use skrifa::MetadataProvider as _;
    use skrifa::raw::TableProvider as _;
    let font = skrifa::FontRef::from_index(font, index).ok()?;
    if font.colr().is_ok() || font.cbdt().is_ok() || font.sbix().is_ok() || font.svg().is_ok() {
        return None;
    }
    let coords: Vec<skrifa::raw::types::F2Dot14> = coords.iter().map(|&c| skrifa::raw::types::F2Dot14::from_bits(c)).collect();
    let metrics = font.glyph_metrics(skrifa::instance::Size::new(size), skrifa::instance::LocationRef::new(&coords));
    let mut ink: Option<Rect> = None;
    for (id, x, y) in glyphs {
        let Some(b) = metrics.bounds(skrifa::GlyphId::new(id)) else { continue };
        if b.x_max <= b.x_min || b.y_max <= b.y_min {
            continue;
        }
        let r = Rect::new(f64::from(x + b.x_min), f64::from(y - b.y_max), f64::from(x + b.x_max), f64::from(y - b.y_min));
        ink = Some(ink.map_or(r, |i| i.union(r)));
    }
    ink.map(|i| i.inflate(1.0, 1.0))
}

/// How far (CSS px) an element paints outside its border box: its box shadows, outline and
/// text shadows, plus a pixel for antialiasing. Its filter's reach is [`filter_reach`].
pub fn ink_outset(node: &crate::Node) -> f64 {
    let Some(style) = node.primary_styles() else { return 1.0 };
    let mut outset: f64 = 1.0;
    for shadow in style.get_effects().box_shadow.0.iter() {
        let reach = shadow.base.horizontal.px().abs().max(shadow.base.vertical.px().abs()) + shadow.base.blur.px() + shadow.spread.px().max(0.0);
        outset = outset.max(reach as f64 + 1.0);
    }
    for shadow in style.get_inherited_text().text_shadow.0.iter() {
        let reach = shadow.horizontal.px().abs().max(shadow.vertical.px().abs()) + shadow.blur.px();
        outset = outset.max(reach as f64 + 1.0);
    }
    let outline = style.get_outline();
    if !outline.outline_style.none_or_hidden() {
        let reach = outline.outline_width.0.to_f32_px() + outline.outline_offset.to_f32_px().max(0.0);
        outset = outset.max(reach as f64 + 1.0);
    }
    outset
}

/// How far (CSS px) an element's `filter` spreads the pixels drawn into it (its own and its
/// subtree's): a blur three standard deviations, a drop shadow three of its blur plus its
/// offset; colour filters (brightness, opacity, ...) none; a chain the sum. A `url()` filter is
/// not drawn (blitz-paint filters.rs), so it spreads nothing either.
pub fn filter_reach(node: &crate::Node) -> f64 {
    use style::computed_values::filter::single_value::T as Filter;
    let Some(style) = node.primary_styles() else { return 0.0 };
    let filters = &style.get_effects().filter.0;
    if filters.is_empty() {
        return 0.0;
    }
    let mut reach = 0.0f64;
    for filter in filters.iter() {
        match filter {
            Filter::Blur(sigma) => reach += 3.0 * sigma.px() as f64,
            Filter::DropShadow(shadow) => {
                reach += 3.0 * shadow.blur.px() as f64 + shadow.horizontal.px().abs().max(shadow.vertical.px().abs()) as f64;
            }
            _ => {}
        }
    }
    reach
}
