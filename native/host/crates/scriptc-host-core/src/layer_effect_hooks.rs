//! The host's layer effects (blitz-ui `layer_effects`) on the window's compositor layers (compositor_layers.rs): an
//! element with a `--layer-effect` is promoted to a layer, and its texture is drawn through the effect's shader in
//! place of the plain blit. Installed at window open as the window's [`LayerHooks`] unless an embedder installed its
//! own; SCRIPTC_HOST_LAYER_EFFECTS=0 leaves them out (the A/B: such elements then paint plain, as on the web).
//!
//! - `promote`: the element carries an effect of its own that parses (`has_layer_effect`). It must still be a stacking
//!   context (`isolation: isolate`, say) to become a layer.
//! - `reach`: a glow's radius (device px) past the element, for the window's check that nothing painted after it is
//!   touched (the texture's 384 px margin holds the glow's 128 px at most); a pixel for a displacement's edge.
//! - `sync` (the window's thread): each composited layer's effect and its clock (`EffectTracker`), copied for the
//!   composite with the document's time at that instant. Answers whether an effect animates: the window then
//!   composites every vsync, and the layer's texture is not painted again for it. A pointer resting over an effect that
//!   follows it (relief, foil) animates nothing.
//! - `wants_frame`: the pointer moved while an effect follows it (the window's mouse moves, `set_pointer`): one frame,
//!   composited, for each move.
//! - `prepare` and `draw` (the thread that composites): the effect pass (`LayerEffects`, one per target format) at the
//!   document's time now, measured on from the last sync, so an effect moves at every composite even while the
//!   window's thread is busy.
//!
//! The window's pass is built off the window's thread in two stages, since its shaders take hundreds of ms on DX12 (a
//! hitch in the composite otherwise): the quick pass (the first round's effects: ripple, glow, dissolve, wipe; DX12
//! about 100 ms) when the window opens, and the second round's parts (the whole shader, the distance field, the shared
//! textures; DX12 200-400 ms) when the first element with such a family is promoted, so a page with none never pays
//! for them. A layer draws plain until its stage is ready. A run that captures its frames (SCRIPTC_HOST_CAPTURE) builds
//! the whole pass at window open instead, unless SCRIPTC_HOST_LAYER_EFFECTS_EARLY=0 (the guard that times the stages).

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use blitz_dom::{BaseDocument, NodeId};
use blitz_ui::layer_effects::{EffectDraw, EffectList, EffectTracker, FullParts, Inputs, LayerEffects, MAX_GLOW_PAD, Materials, PreparedDraw, element_effect_text, has_layer_effect};
use gpu_stream_wgpu::wgpu;

use crate::compositor_layers::{LayerDraw, LayerHooks};

/// The pointer in the window (device px), while it is over the window: the window's mouse moves set it.
static POINTER: Mutex<Option<(f64, f64)>> = Mutex::new(None);
/// A composited layer's effect follows the pointer (a relief lit from it, a foil): as of the last sync.
static FOLLOWED: AtomicBool = AtomicBool::new(false);
/// The pointer moved since the last sync while an effect follows it: the window makes a frame for it.
static POINTER_MOVED: AtomicBool = AtomicBool::new(false);

/// The window's pointer moved to (x, y) device px, or left (None).
pub fn set_pointer(at: Option<(f64, f64)>) {
    let before = std::mem::replace(&mut *POINTER.lock().unwrap_or_else(|e| e.into_inner()), at);
    if before != at && FOLLOWED.load(Ordering::Acquire) {
        POINTER_MOVED.store(true, Ordering::Release);
    }
}

/// SCRIPTC_HOST_LAYER_EFFECTS: `0` leaves the effects out; on otherwise.
pub fn enabled() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var("SCRIPTC_HOST_LAYER_EFFECTS").as_deref() != Ok("0"))
}

/// The effects as the window's layer hooks, unless they are off or an embedder installed hooks of its own. `device` and
/// `format` are the window's: the quick pass for them starts building now, on a thread of its own.
pub fn install(device: &wgpu::Device, format: wgpu::TextureFormat) {
    if enabled() && crate::compositor_layers::enabled() && !crate::compositor_layers::has_hooks() {
        let hooks = EffectHooks { window: Some((device.clone(), format)), ..EffectHooks::default() };
        // A run that captures its last frame (SCRIPTC_HOST_CAPTURE: a test's, a screenshot's) builds the whole pass now,
        // so a page that closes a few frames after its first effect still captures it; SCRIPTC_HOST_LAYER_EFFECTS_EARLY=0
        // leaves the stages as a user's window has them.
        let early = std::env::var_os("SCRIPTC_HOST_CAPTURE").is_some() && std::env::var("SCRIPTC_HOST_LAYER_EFFECTS_EARLY").as_deref() != Ok("0");
        if early {
            hooks.passes.lock().unwrap_or_else(|e| e.into_inner()).push(whole_pass(device, format));
            hooks.warming.store(true, Ordering::Release);
            hooks.warming_full.store(true, Ordering::Release);
        } else {
            hooks.warm();
        }
        crate::compositor_layers::set_hooks(Arc::new(hooks));
    }
}

/// The embedder's materials, read once (a second target format, a capture's, takes the same ones). What cannot be read
/// is reported, and the motifs are procedural.
fn materials() -> Option<Materials> {
    static MADE: std::sync::OnceLock<Option<Materials>> = std::sync::OnceLock::new();
    MADE.get_or_init(|| {
        let made = Materials::from_file(crate::layer::get().effect_materials()?, |file| {
            let image = image::load_from_memory(file).map_err(|e| e.to_string())?;
            Ok((image.width(), image.height(), image.into_rgba8().into_raw()))
        });
        made.map_err(|e| eprintln!("scriptc-host layer effects: the materials: {e}")).ok()
    })
    .clone()
}

/// The whole pass, with the embedder's materials.
fn whole_pass(device: &wgpu::Device, format: wgpu::TextureFormat) -> LayerEffects {
    let mut pass = LayerEffects::new_quick(device, format);
    pass.add_full(LayerEffects::full_parts_with(device, format, materials()));
    pass
}

#[derive(Default)]
struct EffectHooks {
    /// The window's device and surface format, whose pass is built ahead ([`Self::warm`], [`Self::warm_full`]).
    window: Option<(wgpu::Device, wgpu::TextureFormat)>,
    /// The window's quick pass is being built, or is made.
    warming: AtomicBool,
    /// The window's second-round parts are being built, or are made.
    warming_full: AtomicBool,
    /// Those parts once built, until the composite adds them to the window's pass.
    full_parts: Arc<Mutex<Option<FullParts>>>,
    /// The window's thread's: each effected element's text and clock.
    tracker: Mutex<EffectTracker>,
    /// What the composite reads: the composited layers' effects, and the document's time at an instant.
    shared: Mutex<Shared>,
    /// The effect pass for each target format the composite draws into (the window's surface, a capture).
    passes: Arc<Mutex<Vec<LayerEffects>>>,
}

#[derive(Default)]
struct Shared {
    /// Each composited layer's effects, when their clock started (the document's seconds) and its inputs: plain data,
    /// copied.
    effects: HashMap<u64, (EffectList, f64, Inputs)>,
    clock: Option<(f64, Instant)>,
}

/// A composite's effected layers made ready, by their place in paint order.
struct Prepared {
    format: wgpu::TextureFormat,
    by_order: HashMap<usize, PreparedDraw>,
}

impl EffectHooks {
    /// The window's quick pass built on a thread of its own (DX12 about 100 ms of shaders, a hitch on the thread that
    /// composites otherwise), from window open.
    fn warm(&self) {
        let Some((device, format)) = self.window.clone() else { return };
        if self.warming.swap(true, Ordering::AcqRel) {
            return;
        }
        let passes = self.passes.clone();
        let spawned = std::thread::Builder::new().name("scriptc-host layer effects".into()).spawn(move || {
            let pass = LayerEffects::new_quick(&device, format);
            let mut passes = passes.lock().unwrap_or_else(|e| e.into_inner());
            if !passes.iter().any(|p| p.format() == format) {
                passes.push(pass);
            }
        });
        if spawned.is_err() {
            // No thread: the composite makes the pass itself.
            self.warming.store(false, Ordering::Release);
        }
    }

    /// The window's second-round parts built on a thread of its own (DX12 200-400 ms), the first time an effect needs
    /// them: a page without the second round's families never pays for them.
    fn warm_full(&self) {
        let Some((device, format)) = self.window.clone() else { return };
        if self.warming_full.swap(true, Ordering::AcqRel) {
            return;
        }
        let parts = self.full_parts.clone();
        let spawned = std::thread::Builder::new().name("scriptc-host layer effects (full)".into()).spawn(move || {
            let built = LayerEffects::full_parts_with(&device, format, materials());
            *parts.lock().unwrap_or_else(|e| e.into_inner()) = Some(built);
        });
        if spawned.is_err() {
            self.warming_full.store(false, Ordering::Release);
        }
    }
}

impl LayerHooks for EffectHooks {
    fn promote(&self, doc: &BaseDocument, node: NodeId) -> bool {
        let effect = has_layer_effect(doc, node);
        if effect {
            self.warm();
            if !self.warming_full.load(Ordering::Acquire) && element_effect_text(doc, node).and_then(|t| EffectList::parse(&t).ok()).is_some_and(|l| l.needs_full()) {
                self.warm_full();
            }
        }
        effect
    }

    fn reach(&self, doc: &BaseDocument, node: NodeId) -> f64 {
        let Some(list) = element_effect_text(doc, node).and_then(|t| EffectList::parse(&t).ok()) else { return 0.0 };
        let zoom = doc.get_node(node).and_then(|n| n.primary_styles().map(|s| f64::from(s.effective_zoom.value()))).unwrap_or(1.0);
        let glow = list.glow.filter(|g| g.strength > 0.0 && g.color[3] > 0.0).map_or(0.0, |g| (f64::from(g.radius) * doc.viewport().scale_f64() * zoom).ceil().clamp(0.0, f64::from(MAX_GLOW_PAD)));
        // A displacement (ripple, shockwave) reads inside the layer's texture, so it draws nothing past the texture; its
        // displaced, antialiased edge lands up to a device pixel past the element's measured bounds (the texture's
        // whole pixels).
        let displaced = list.ripple.is_some_and(|r| r.amplitude != 0.0) || list.shockwave.is_some_and(|s| s.amplitude != 0.0);
        glow.max(if displaced { 1.0 } else { 0.0 })
    }

    fn sync(&self, doc: &BaseDocument, layers: &[LayerDraw], now: f64) -> bool {
        let mut tracker = self.tracker.lock().unwrap_or_else(|e| e.into_inner());
        // The composited layers, and the elements already tracked (one painted in place for a while keeps its clock
        // until its effect goes).
        let mut nodes: Vec<NodeId> = layers.iter().map(|l| NodeId::from_u64(l.node)).collect();
        nodes.extend(tracker.nodes().filter(|n| !layers.iter().any(|l| l.node == n.as_u64())));
        tracker.sync(doc, nodes, now);
        // The pointer over each composited layer: into its texture, then its border box's CSS px; over the element
        // itself when the hovered node is it or inside it.
        let pointer = *POINTER.lock().unwrap_or_else(|e| e.into_inner());
        let hovered = doc.get_hover_node_id();
        for l in layers {
            let node = NodeId::from_u64(l.node);
            let at = pointer.and_then(|(x, y)| {
                let t = l.transform.inverse() * kurbo::Point::new(x, y);
                let (w, h) = (f64::from(l.texture.width()), f64::from(l.texture.height()));
                (t.x >= 0.0 && t.y >= 0.0 && t.x <= w && t.y <= h && l.texel_scale > 0.0)
                    .then(|| [((t.x - l.border_box.x0) / f64::from(l.texel_scale)) as f32, ((t.y - l.border_box.y0) / f64::from(l.texel_scale)) as f32])
            });
            let mut inside = false;
            let mut cursor = hovered;
            while let Some(n) = cursor {
                if n == node {
                    inside = true;
                    break;
                }
                cursor = doc.get_node(n).and_then(|n| n.parent);
            }
            tracker.set_pointer(node, at, inside, now);
        }
        let effects: HashMap<u64, (EffectList, f64, Inputs)> = layers.iter().filter_map(|l| tracker.get(NodeId::from_u64(l.node)).map(|e| (l.node, (e.effects, e.started, e.inputs.inputs)))).collect();
        let animating = effects.values().any(|(list, started, inputs)| list.animating_with((now - started).max(0.0) as f32, &inputs.at(now)));
        // A pointer at rest animates nothing; its moves ask for their frames (`wants_frame`), each composited.
        let followed = effects.values().any(|(list, ..)| list.follows_pointer());
        FOLLOWED.store(followed, Ordering::Release);
        let moved = POINTER_MOVED.swap(false, Ordering::AcqRel) && followed;
        let mut shared = self.shared.lock().unwrap_or_else(|e| e.into_inner());
        shared.effects = effects;
        shared.clock = Some((now, Instant::now()));
        animating || moved
    }

    fn wants_frame(&self) -> bool {
        POINTER_MOVED.load(Ordering::Acquire)
    }

    fn prepare(&self, device: &wgpu::Device, queue: &wgpu::Queue, encoder: &mut wgpu::CommandEncoder, size: (u32, u32), format: wgpu::TextureFormat, layers: &[LayerDraw]) -> Option<Box<dyn std::any::Any + Send>> {
        let (effects, now) = {
            let shared = self.shared.lock().unwrap_or_else(|e| e.into_inner());
            let (then, at) = shared.clock?;
            let effects: Vec<(usize, (EffectList, f64, Inputs))> = layers.iter().filter_map(|l| shared.effects.get(&l.node).map(|e| (l.order, *e))).collect();
            (effects, then + at.elapsed().as_secs_f64())
        };
        let count = effects.len();
        if effects.is_empty() {
            return None;
        }
        let mut passes = self.passes.lock().unwrap_or_else(|e| e.into_inner());
        let window = self.window.as_ref().is_some_and(|(_, f)| *f == format);
        let at = match passes.iter().position(|p| p.format() == format) {
            Some(at) => at,
            // The window's quick pass still building: these layers draw plain until it is made (a few frames).
            None if window && self.warming.load(Ordering::Acquire) => return None,
            // Another target (a capture's): the whole pass made here.
            None => {
                passes.push(whole_pass(device, format));
                passes.len() - 1
            }
        };
        // The window's second-round parts, once built.
        if window && !passes[at].has_full() {
            let mut parts = self.full_parts.lock().unwrap_or_else(|e| e.into_inner());
            if parts.as_ref().is_some_and(|p| p.format() == format) {
                passes[at].add_full(parts.take().expect("checked"));
            }
        }
        let has_full = passes[at].has_full();
        // A second-round family before those parts are here: that layer draws plain meanwhile (their build asked for).
        let effects: Vec<&(usize, (EffectList, f64, Inputs))> = effects.iter().filter(|(_, (list, ..))| has_full || !list.needs_full()).collect();
        if effects.len() < count {
            self.warm_full();
        }
        if effects.is_empty() {
            return None;
        }
        let draws: Vec<EffectDraw> = effects
            .iter()
            .filter_map(|(order, (list, started, inputs))| {
                let l = layers.iter().find(|l| l.order == *order)?;
                let c = l.transform.as_coeffs();
                let b = l.border_box;
                Some(EffectDraw {
                    key: l.node,
                    layer: &l.texture,
                    content_version: l.version,
                    transform: [c[0] as f32, c[1] as f32, c[2] as f32, c[3] as f32, c[4] as f32, c[5] as f32],
                    opacity: l.opacity,
                    scale: l.texel_scale,
                    time: (now - started).max(0.0) as f32,
                    effects: list,
                    inputs: inputs.at(now),
                    bounds: Some([b.x0 as f32, b.y0 as f32, b.x1 as f32, b.y1 as f32]),
                    clip: Some([l.clip.x0 as f32, l.clip.y0 as f32, l.clip.x1 as f32, l.clip.y1 as f32]),
                })
            })
            .collect();
        let prepared = passes[at].prepare(device, queue, encoder, size, &draws);
        let by_order = effects.iter().map(|(order, _)| *order).zip(prepared).collect();
        Some(Box::new(Prepared { format, by_order }))
    }

    fn takes(&self, prepared: &(dyn std::any::Any + Send), layer: &LayerDraw) -> bool {
        prepared.downcast_ref::<Prepared>().is_some_and(|p| p.by_order.contains_key(&layer.order))
    }

    fn draw(&self, prepared: &(dyn std::any::Any + Send), pass: &mut wgpu::RenderPass<'_>, layer: &LayerDraw, size: (u32, u32)) -> bool {
        let Some(p) = prepared.downcast_ref::<Prepared>() else { return false };
        let Some(d) = p.by_order.get(&layer.order) else { return false };
        let passes = self.passes.lock().unwrap_or_else(|e| e.into_inner());
        let Some(fx) = passes.iter().find(|f| f.format() == p.format) else { return false };
        fx.draw(pass, d, size);
        true
    }
}
