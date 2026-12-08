//! HTML-in-Canvas on the host: the canvas methods and the `paint` event of a canvas that lays out its children.
//!
//! A `<canvas>` is drawable with a `layoutsubtree` attribute or `content="drawable"` (the two dialects of the
//! proposal; blitz-dom `BaseDocument::is_drawable_canvas`): its children are laid out and hit-tested but not painted,
//! the page draws them.
//! - **Reflection.** `content` reflects the `content` attribute, and `layoutSubtree` the `layoutsubtree` attribute.
//! - **Paint.** `requestPaint()` asks for a `paint` event at the canvas in the next rendering update: after the frame's
//!   callbacks, its layout and its observers (`deliver`). A change under the canvas fires one too. The event's
//!   `changedElements` are what changed since its last paint: on a `content="drawable"` canvas without `layoutsubtree`
//!   the drawable elements (a `drawable` attribute, at any depth) a change is under, and every one under a change
//!   outside them; on a `layoutsubtree` canvas its children. Empty when nothing changed, the proposal's "unknown
//!   attribution": a listener refreshes every element.
//! - **Image size.** `getElementImageDefaultSize(element)` is the element's border box in device pixels.
//! - **Geometry.** `updateElementGeometry(element, { canvasTransform, canvasClip, preserveHitTestOrder })` keeps the
//!   transform the page drew the element with (from its border box's CSS px to the canvas's border box's) and its clip
//!   (in the element's CSS px). `getElementTransform` reads it back as a DOMMatrix (the identity when none is set), and
//!   `clearElementGeometry` drops it.
//! - **Hit test.** The document's hit test stops at a drawable canvas (blitz-dom `Node::hit_subtree`). `hit_child`
//!   maps the canvas point through the transform of each element with geometry whose nearest canvas ancestor is this
//!   canvas (a child or any deeper descendant, as Chromium hit-tests them; its z = 0 plane, so a perspective tilt is
//!   followed), last updated first, refuses it outside the clip, and tests that element's subtree. An update without
//!   `preserveHitTestOrder` puts the element on top of the order; with it, the element keeps its place.

use std::cell::RefCell;
use std::collections::HashMap;

use blitz_dom::NodeId;

use crate::geometry::{self, Matrix};
use crate::objects::{self, Value};

/// The canvas methods of the proposal, on every `<canvas>` (as a browser with it has them).
pub const CANVAS_METHODS: &[&str] = &["requestPaint", "getElementImageDefaultSize", "updateElementGeometry", "clearElementGeometry", "getElementTransform"];

/// The geometry a page drew a canvas child with: the canvas-space transform and, when given, the clip (canvas px).
#[derive(Clone, Copy, Debug)]
pub struct ElementGeometry {
    pub transform: Matrix,
    pub clip: Option<[f64; 4]>,
}

thread_local! {
    /// Canvases with a paint requested, in request order (each once).
    static PAINT_REQUESTED: RefCell<Vec<NodeId>> = const { RefCell::new(Vec::new()) };
    /// Canvases given a `content` or `layoutsubtree` attribute: those whose children's changes fire paint, while drawable.
    static DRAWABLES: RefCell<Vec<NodeId>> = const { RefCell::new(Vec::new()) };
    /// Each canvas's children's geometry, in hit-test order (the last on top).
    static GEOMETRY: RefCell<HashMap<NodeId, Vec<(NodeId, ElementGeometry)>>> = RefCell::new(HashMap::new());
}

/// Whether a paint is waiting for the next rendering update (the window then makes a frame for it).
pub fn paint_pending() -> bool {
    PAINT_REQUESTED.with(|p| !p.borrow().is_empty())
        || DRAWABLES.with(|d| {
            let d = d.borrow();
            !d.is_empty() && crate::dom::with_document_quiet(|doc| d.iter().any(|c| doc.get_node(*c).is_some_and(|n| !n.drawable_changes.borrow().is_empty())))
        })
}

/// A canvas given a `content` or `layoutsubtree` attribute (dom.rs set_attr): while it is drawable, a change under one
/// of its children fires paint at it with that child in changedElements (blitz-dom `take_drawable_changes`).
pub fn note_canvas(canvas: NodeId) {
    DRAWABLES.with(|d| {
        let mut d = d.borrow_mut();
        if !d.contains(&canvas) {
            d.push(canvas);
        }
    });
}

/// The geometry the page gave `element` in `canvas`, if any.
pub fn canvas_geometry(canvas: NodeId, element: NodeId) -> Option<ElementGeometry> {
    GEOMETRY.with(|g| g.borrow().get(&canvas).and_then(|list| list.iter().find(|(e, _)| *e == element).map(|(_, g)| *g)))
}

/// The point of the element's z = 0 plane that `m` takes to the canvas point (x, y), if one is in front: the
/// inverse of the plane's homography (columns m11 m21 m41, m12 m22 m42, m14 m24 m44).
fn unproject(m: &Matrix, x: f64, y: f64) -> Option<(f64, f64)> {
    let m = &m.m;
    let (a, b, c) = (m[0], m[4], m[12]);
    let (d, e, f) = (m[1], m[5], m[13]);
    let (g, h, i) = (m[3], m[7], m[15]);
    let det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if det == 0.0 || !det.is_finite() {
        return None;
    }
    let lx = ((e * i - f * h) * x + (c * h - b * i) * y + (b * f - c * e)) / det;
    let ly = ((f * g - d * i) * x + (a * i - c * g) * y + (c * d - a * f)) / det;
    let lw = ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d)) / det;
    if lw == 0.0 {
        return None;
    }
    let (lx, ly) = (lx / lw, ly / lw);
    // The point must be in front of the viewer: a positive w where the plane maps it.
    let w = g * lx + h * ly + i;
    (w > 0.0 && lx.is_finite() && ly.is_finite()).then_some((lx, ly))
}

/// The element the page drew in the drawable `canvas` at (x, y) in the canvas's border box (CSS px), from blitz-dom's
/// hit of the canvas: the topmost child with geometry whose clip holds the mapped point and whose subtree is hit
/// there, with the point in the hit node's own space (a drawable canvas inside the child is hit-tested on from there).
/// `None` falls through to the canvas.
pub fn hit_child(doc: &blitz_dom::BaseDocument, canvas: NodeId, x: f64, y: f64) -> Option<(NodeId, f64, f64)> {
    let list = GEOMETRY.with(|g| g.borrow().get(&canvas).cloned()).unwrap_or_default();
    for (element, geometry) in list.iter().rev() {
        // Only an element still under the canvas, with no nearer canvas above it (a removed or moved one holds no hit
        // region here): the canvas's own child, or an element deeper down, as a root that wraps its layers puts them.
        if !nearest_canvas_is(doc, *element, canvas) {
            continue;
        }
        let Some((lx, ly)) = unproject(&geometry.transform, x, y) else { continue };
        if let Some([cx, cy, cw, ch]) = geometry.clip {
            if lx < cx || ly < cy || lx > cx + cw || ly > cy + ch {
                continue;
            }
        }
        if let Some(hit) = doc.hit_subtree(*element, lx as f32, ly as f32) {
            return Some((hit.node_id, f64::from(hit.x), f64::from(hit.y)));
        }
    }
    None
}

fn element_arg(name: &str, args: &[Value]) -> Result<NodeId, String> {
    match args.first() {
        Some(Value::Object(r)) => objects::node_id(*r).ok_or_else(|| format!("Failed to execute '{name}' on 'HTMLCanvasElement': parameter 1 is not of type 'Element'.")),
        _ => Err(format!("Failed to execute '{name}' on 'HTMLCanvasElement': parameter 1 is not of type 'Element'.")),
    }
}

/// A DOMRectInit's x, y, width and height (absent members 0).
fn rect_init(v: &Value) -> Result<Option<[f64; 4]>, String> {
    let Value::Object(r) = v else { return Ok(None) };
    let mut out = [0.0; 4];
    for (i, key) in ["x", "y", "width", "height"].into_iter().enumerate() {
        if let Value::Number(n) = objects::get(*r, key)? {
            out[i] = n;
        }
    }
    Ok(Some(out))
}

pub fn call(canvas: NodeId, name: &str, args: &[Value]) -> Result<Value, String> {
    match name {
        "requestPaint" => {
            PAINT_REQUESTED.with(|p| {
                let mut p = p.borrow_mut();
                if !p.contains(&canvas) {
                    p.push(canvas);
                }
            });
            crate::window::wake();
            Ok(Value::Undefined)
        }
        "getElementImageDefaultSize" => {
            let element = element_arg(name, args)?;
            let (width, height) = crate::dom::with_document_quiet(|doc| {
                crate::dom::resolve_doc(doc, "getElementImageDefaultSize");
                let v = doc.viewport();
                let dpr = f64::from(v.hidpi_scale * v.zoom);
                let size = doc.get_node(element).map(|node| node.final_layout().size).unwrap_or_default();
                (f64::from(size.width) * dpr, f64::from(size.height) * dpr)
            });
            let size = crate::values::new_object();
            let Value::Object(r) = size else { unreachable!() };
            crate::values::set(r, "width", Value::Number(width))?;
            crate::values::set(r, "height", Value::Number(height))?;
            Ok(size)
        }
        "updateElementGeometry" => {
            let element = element_arg(name, args)?;
            let (transform, clip, preserve) = match args.get(1) {
                Some(Value::Object(options)) => {
                    let transform = objects::get(*options, "canvasTransform")?;
                    let clip = objects::get(*options, "canvasClip")?;
                    let preserve = crate::values::truthy(&objects::get(*options, "preserveHitTestOrder")?);
                    (geometry::matrix_from_value(Some(&transform))?, rect_init(&clip)?, preserve)
                }
                _ => (geometry::matrix_from_value(None)?, None, false),
            };
            let entry = ElementGeometry { transform, clip };
            // getElementTransform and hit testing read it (the page's epoch).
            crate::dom::bump_epoch();
            GEOMETRY.with(|g| {
                let mut g = g.borrow_mut();
                let list = g.entry(canvas).or_default();
                match list.iter().position(|(e, _)| *e == element) {
                    Some(at) if preserve => list[at].1 = entry,
                    Some(at) => {
                        list.remove(at);
                        list.push((element, entry));
                    }
                    None => list.push((element, entry)),
                }
            });
            Ok(Value::Undefined)
        }
        "clearElementGeometry" => {
            let element = element_arg(name, args)?;
            crate::dom::bump_epoch();
            GEOMETRY.with(|g| {
                if let Some(list) = g.borrow_mut().get_mut(&canvas) {
                    list.retain(|(e, _)| *e != element);
                }
            });
            Ok(Value::Undefined)
        }
        "getElementTransform" => {
            let element = element_arg(name, args)?;
            let m = canvas_geometry(canvas, element).map_or_else(|| geometry::matrix_from_value(None), |g| Ok(g.transform))?;
            Ok(objects::new_matrix(m))
        }
        _ => Err(format!("{name} is not a function")),
    }
}

/// The elements with a `drawable` attribute under `node`, in tree order, each once into `list`: those of its canvas (a
/// canvas below, drawable or not, is the nearest canvas of what it holds).
fn drawables_under(doc: &blitz_dom::BaseDocument, node: NodeId, list: &mut Vec<NodeId>) {
    let Some(n) = doc.get_node(node) else { return };
    for &child in &n.children {
        let Some(c) = doc.get_node(child) else { continue };
        if !c.is_element() {
            continue;
        }
        if c.has_drawable_attr() && !list.contains(&child) {
            list.push(child);
        }
        if !is_canvas(c) {
            drawables_under(doc, child, list);
        }
    }
}

fn is_canvas(n: &blitz_dom::Node) -> bool {
    n.element_data().is_some_and(|el| &*el.name.local == "canvas")
}

/// Whether `canvas` is the nearest canvas above `node` (HTML-in-Canvas's eligibility: an element is one of a canvas's
/// drawables only there). False for a node no longer in the canvas's tree (moved out or removed since its change).
fn nearest_canvas_is(doc: &blitz_dom::BaseDocument, node: NodeId, canvas: NodeId) -> bool {
    let mut at = doc.get_node(node).and_then(|n| n.parent);
    while let Some(id) = at {
        let Some(n) = doc.get_node(id) else { return false };
        if is_canvas(n) {
            return id == canvas;
        }
        at = n.parent;
    }
    false
}

/// The rendering update's `paint` events: one at each canvas that asked for one and is still in the document, after
/// its layout. Called by the frame (timers::run_frames' end on the main thread).
pub fn deliver() {
    let requested = PAINT_REQUESTED.with(|p| std::mem::take(&mut *p.borrow_mut()));
    let drawables = DRAWABLES.with(|d| d.borrow().clone());
    if requested.is_empty() && drawables.is_empty() {
        return;
    }
    // The canvases to paint, each with its changed children: the requested ones first, in request order, then those
    // whose children changed. A change is taken once, whether or not the canvas fires (detached, no longer drawable).
    let events: Vec<(NodeId, Vec<NodeId>)> = crate::dom::with_document_quiet(|doc| {
        crate::dom::resolve_doc(doc, "paint events");
        let changed = |doc: &blitz_dom::BaseDocument, canvas: NodeId| -> Vec<NodeId> {
            let taken = doc.take_drawable_changes(canvas).into_iter().filter(|c| doc.get_node(*c).is_some_and(|n| n.is_element()));
            if !doc.get_node(canvas).is_some_and(|n| n.is_content_drawable_canvas()) {
                return taken.collect();
            }
            // A content="drawable" canvas (without layoutsubtree) lists drawable elements: a change outside any (its
            // child that holds it, a wrapper's style the drawable elements under it inherit) lists every drawable
            // element under that child. Only the canvas's drawables as they stand now: a change noted at an element
            // since moved out of the canvas, under a nested canvas, or no longer drawable is not listed.
            let mut list = Vec::new();
            for node in taken {
                if node != canvas && !nearest_canvas_is(doc, node, canvas) {
                    continue;
                }
                if doc.get_node(node).is_some_and(|n| n.has_drawable_attr()) {
                    if !list.contains(&node) {
                        list.push(node);
                    }
                } else {
                    drawables_under(doc, node, &mut list);
                }
            }
            list
        };
        let mut events: Vec<(NodeId, Vec<NodeId>)> = requested.iter().map(|c| (*c, changed(doc, *c))).collect();
        for canvas in &drawables {
            if requested.contains(canvas) {
                continue;
            }
            let children = changed(doc, *canvas);
            if !children.is_empty() && doc.is_drawable_canvas(*canvas) {
                events.push((*canvas, children));
            }
        }
        events
    });
    for (canvas, children) in events {
        if crate::dom::is_connected(canvas) {
            crate::dom::fire_paint(canvas, children);
        }
    }
    // Canvases that left the document stop being watched.
    DRAWABLES.with(|d| d.borrow_mut().retain(|c| crate::dom::is_connected(*c)));
}
