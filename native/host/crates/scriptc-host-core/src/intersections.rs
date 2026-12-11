//! `IntersectionObserver` natively, as Intersection Observer (v1) defines it:
//! - `new IntersectionObserver(callback, { root, rootMargin, threshold })`: `root` an element, a document, or none (the
//!   viewport); `rootMargin` one to four pixel or percent lengths; `threshold` a number or a list of them in [0, 1].
//!   The observer's `root`, `rootMargin` and `thresholds` read back.
//! - `observe(target)`, `unobserve(target)`, `disconnect()`, `takeRecords()`.
//! - Once a frame (after the frame's callbacks and a layout pass, with the other observers: observers.rs `deliver`),
//!   each target's intersection with its root is computed: the target's border box (as `getBoundingClientRect` gives
//!   it) clipped by each ancestor up to the root whose overflow clips, then by the root's rectangle (the viewport, or
//!   the root element's padding box) grown by `rootMargin`. A target whose crossed threshold or intersecting state
//!   changed since the last frame (every target, the first time) is an entry `{ time, rootBounds, boundingClientRect,
//!   intersectionRect, isIntersecting, intersectionRatio, target }`, and each observer with entries is called with
//!   `(entries, observer)`.
use std::cell::RefCell;

use blitz_dom::NodeId;

use crate::objects::{self, Value};
use crate::{abi, dom, values};

type Rect = [f64; 4];

#[derive(Clone, Copy, Debug)]
enum Margin {
    Px(f64),
    Percent(f64),
}

struct Entry {
    time: f64,
    root_bounds: Rect,
    bounding: Rect,
    intersection: Rect,
    is_intersecting: bool,
    ratio: f64,
    target: NodeId,
}

struct Observer {
    callback: u64,
    handle: u64,
    /// None: the viewport (implicit root); Some(node): an element, or a document (whose root is its viewport).
    root: Option<NodeId>,
    /// The root's object as given (a document or an element), held.
    root_value: Option<u64>,
    margin: [Margin; 4],
    margin_text: String,
    thresholds: Vec<f64>,
    /// Observed targets and the (threshold index, intersecting) last reported (None: not yet).
    targets: Vec<(NodeId, Option<(usize, bool)>)>,
    queued: Vec<Entry>,
}

thread_local! {
    static OBSERVERS: RefCell<Vec<Option<Observer>>> = const { RefCell::new(Vec::new()) };
}

fn parse_margin(text: &str) -> Option<[Margin; 4]> {
    let parts: Vec<Margin> = text
        .split_whitespace()
        .map(|p| {
            if let Some(n) = p.strip_suffix('%') {
                n.parse().ok().map(Margin::Percent)
            } else if let Some(n) = p.strip_suffix("px") {
                n.parse().ok().map(Margin::Px)
            } else if p == "0" {
                Some(Margin::Px(0.0))
            } else {
                None
            }
        })
        .collect::<Option<_>>()?;
    Some(match parts.len() {
        0 => [Margin::Px(0.0); 4],
        1 => [parts[0]; 4],
        2 => [parts[0], parts[1], parts[0], parts[1]],
        3 => [parts[0], parts[1], parts[2], parts[1]],
        4 => [parts[0], parts[1], parts[2], parts[3]],
        _ => return None,
    })
}

fn margin_text(m: &[Margin; 4]) -> String {
    let one = |m: &Margin| match m {
        Margin::Px(x) => format!("{}px", fmt(*x)),
        Margin::Percent(x) => format!("{}%", fmt(*x)),
    };
    m.iter().map(one).collect::<Vec<_>>().join(" ")
}

fn fmt(x: f64) -> String {
    if x == x.trunc() { format!("{}", x as i64) } else { format!("{x}") }
}

fn num(v: &Value) -> Option<f64> {
    match v {
        Value::Number(x) => Some(*x),
        Value::Str(s) => s.trim().parse().ok(),
        Value::Bool(b) => Some(f64::from(u8::from(*b))),
        Value::Null => Some(0.0),
        _ => None,
    }
}

/// `new IntersectionObserver(callback, options)`: the observer's index, for its host object.
pub fn construct(args: &[Value]) -> Result<u32, String> {
    const AT: &str = "Failed to construct 'IntersectionObserver':";
    let Some(Value::Closure(callback)) = args.first() else {
        return Err(format!("{AT} parameter 1 is not of type 'Function'."));
    };
    let mut root = None;
    let mut root_value = None;
    let mut margin = [Margin::Px(0.0); 4];
    let mut thresholds = vec![0.0];
    if let Some(Value::Object(o)) = args.get(1) {
        let get = |k: &str| objects::get(*o, k).ok().filter(|v| !matches!(v, Value::Undefined));
        match get("root") {
            None | Some(Value::Null) => {}
            Some(Value::Object(r)) => {
                let n = objects::node_of(r).ok_or_else(|| format!("{AT} Failed to read the 'root' property from 'IntersectionObserverInit': The provided value is not of type '(Document or Element)'."))?;
                root = Some(n);
                root_value = Some(r);
            }
            Some(_) => return Err(format!("{AT} Failed to read the 'root' property from 'IntersectionObserverInit': The provided value is not of type '(Document or Element)'.")),
        }
        if let Some(v) = get("rootMargin") {
            margin = parse_margin(&objects::to_display(&v)).ok_or_else(|| dom_syntax_error(&format!("{AT} rootMargin must be specified in pixels or percent.")))?;
        }
        if let Some(v) = get("threshold") {
            let list = match &v {
                Value::Object(r) if values::is_array(*r) => {
                    let n = num(&objects::get(*r, "length").unwrap_or(Value::Number(0.0))).unwrap_or(0.0) as usize;
                    (0..n).map(|i| objects::get(*r, &i.to_string()).unwrap_or(Value::Undefined)).collect::<Vec<_>>()
                }
                other => vec![other.clone()],
            };
            let mut t = Vec::new();
            for v in &list {
                let x = num(v).filter(|x| x.is_finite()).ok_or_else(|| format!("{AT} The provided double value is non-finite."))?;
                if !(0.0..=1.0).contains(&x) {
                    return Err(range_error(&format!("{AT} Threshold values must be numbers between 0 and 1")));
                }
                t.push(x);
            }
            t.sort_by(f64::total_cmp);
            thresholds = if t.is_empty() { vec![0.0] } else { t };
        }
    }
    abi::closure_retain(*callback);
    if let Some(r) = root_value {
        objects::retain(r);
    }
    let text = margin_text(&margin);
    Ok(OBSERVERS.with(|o| {
        let mut o = o.borrow_mut();
        o.push(Some(Observer { callback: *callback, handle: 0, root, root_value, margin, margin_text: text, thresholds, targets: Vec::new(), queued: Vec::new() }));
        o.len() as u32 - 1
    }))
}

fn dom_syntax_error(message: &str) -> String {
    abi::throw(values::new_error("SyntaxError", message))
}

fn range_error(message: &str) -> String {
    abi::throw(values::new_error("RangeError", message))
}

pub fn set_handle(id: u32, handle: u64) {
    OBSERVERS.with(|o| {
        if let Some(Some(obs)) = o.borrow_mut().get_mut(id as usize) {
            objects::retain(handle);
            obs.handle = handle;
        }
    });
}

pub fn has_method(name: &str) -> bool {
    matches!(name, "observe" | "unobserve" | "disconnect" | "takeRecords")
}

/// The observer's `root`, `rootMargin`, `thresholds` (and `scrollMargin`, `delay`, `trackVisibility` as v2 defaults).
pub fn get(id: u32, name: &str) -> Option<Value> {
    OBSERVERS.with(|o| {
        let o = o.borrow();
        let obs = o.get(id as usize)?.as_ref()?;
        Some(match name {
            "root" => obs.root_value.map_or(Value::Null, Value::Object),
            "rootMargin" => Value::Str(obs.margin_text.clone()),
            "scrollMargin" => Value::Str("0px 0px 0px 0px".into()),
            "thresholds" => values::new_array(&obs.thresholds.iter().map(|t| Value::Number(*t)).collect::<Vec<_>>()),
            "delay" => Value::Number(0.0),
            "trackVisibility" => Value::Bool(false),
            _ => return None,
        })
    })
}

pub fn call(id: u32, name: &str, args: &[Value]) -> Result<Value, String> {
    let target = args.first().and_then(|v| match v {
        Value::Object(r) => objects::node_of(*r),
        _ => None,
    });
    if name == "takeRecords" {
        let entries = OBSERVERS.with(|o| o.borrow_mut().get_mut(id as usize).and_then(|o| o.as_mut()).map(|obs| std::mem::take(&mut obs.queued)).unwrap_or_default());
        return Ok(entry_list(entries));
    }
    OBSERVERS.with(|o| {
        let mut o = o.borrow_mut();
        let Some(Some(obs)) = o.get_mut(id as usize) else { return Ok(Value::Undefined) };
        match name {
            "observe" => {
                let target = target.filter(|t| dom::with_document_quiet(|doc| doc.get_node(*t).is_some_and(|n| n.is_element())))
                    .ok_or("Failed to execute 'observe' on 'IntersectionObserver': parameter 1 is not of type 'Element'.")?;
                if !obs.targets.iter().any(|(t, _)| *t == target) {
                    obs.targets.push((target, None));
                }
                Ok(Value::Undefined)
            }
            "unobserve" => {
                if let Some(target) = target {
                    obs.targets.retain(|(t, _)| *t != target);
                    obs.queued.retain(|e| e.target != target);
                }
                Ok(Value::Undefined)
            }
            "disconnect" => {
                obs.targets.clear();
                obs.queued.clear();
                Ok(Value::Undefined)
            }
            other => Err(format!("{other} is not a function")),
        }
    })
}

fn rect_value([x, y, w, h]: Rect) -> Value {
    let rect = values::new_object();
    if let Value::Object(r) = rect {
        for (k, v) in [("x", x), ("y", y), ("width", w), ("height", h), ("top", y), ("right", x + w), ("bottom", y + h), ("left", x)] {
            let _ = values::set(r, k, Value::Number(v));
        }
    }
    rect
}

fn entry_list(entries: Vec<Entry>) -> Value {
    let list: Vec<Value> = entries
        .into_iter()
        .map(|e| {
            let entry = values::new_object();
            if let Value::Object(r) = entry {
                let _ = values::set(r, "time", Value::Number(e.time));
                let _ = values::set(r, "rootBounds", rect_value(e.root_bounds));
                let _ = values::set(r, "boundingClientRect", rect_value(e.bounding));
                let _ = values::set(r, "intersectionRect", rect_value(e.intersection));
                let _ = values::set(r, "isIntersecting", Value::Bool(e.is_intersecting));
                let _ = values::set(r, "isVisible", Value::Bool(false));
                let _ = values::set(r, "intersectionRatio", Value::Number(e.ratio));
                let _ = values::set(r, "target", Value::Object(objects::node_ref(e.target)));
            }
            entry
        })
        .collect();
    values::new_array(&list)
}

fn intersect(a: Rect, b: Rect) -> Option<Rect> {
    let (l, t) = (a[0].max(b[0]), a[1].max(b[1]));
    let (r, bt) = ((a[0] + a[2]).min(b[0] + b[2]), (a[1] + a[3]).min(b[1] + b[3]));
    (r >= l && bt >= t).then_some([l, t, r - l, bt - t])
}

/// The viewport in CSS px (the window's size at its scale).
fn viewport(doc: &blitz_dom::BaseDocument) -> Rect {
    let v = doc.viewport();
    let scale = f64::from((v.hidpi_scale * v.zoom).max(0.01));
    [0.0, 0.0, f64::from(v.window_size.0) / scale, f64::from(v.window_size.1) / scale]
}

/// An element's border box as `getBoundingClientRect` gives it.
fn border_box(doc: &blitz_dom::BaseDocument, n: NodeId) -> Rect {
    doc.transformed_client_rect(n).map_or([0.0; 4], |r| [r.x, r.y, r.width, r.height])
}

/// An element's padding box (its border box less its borders), the rectangle its overflow clips to.
fn padding_box(doc: &blitz_dom::BaseDocument, n: NodeId) -> Rect {
    let [x, y, w, h] = border_box(doc, n);
    let b = doc.get_node(n).map(|node| node.final_layout().border).unwrap_or_default();
    let (l, t, r, bt) = (f64::from(b.left), f64::from(b.top), f64::from(b.right), f64::from(b.bottom));
    [x + l, y + t, (w - l - r).max(0.0), (h - t - bt).max(0.0)]
}

fn clips(n: NodeId) -> bool {
    let visible = |v: String| v.is_empty() || v == "visible";
    !(visible(dom::resolved_style(n, "overflow-x")) && visible(dom::resolved_style(n, "overflow-y")))
}

/// One target's (bounding box, intersection, intersecting) against its observer's root.
fn observe_one(root: Option<NodeId>, margin: &[Margin; 4], target: NodeId) -> (Rect, Rect, Rect, bool) {
    let (connected, root_is_element, root_rect, bounding, ancestors) = dom::with_document_quiet(|doc| {
        let root_is_element = root.is_some_and(|r| doc.get_node(r).is_some_and(|n| n.is_element()));
        let root_rect = match root {
            Some(r) if root_is_element => padding_box(doc, r),
            _ => viewport(doc),
        };
        let mut ancestors = Vec::new();
        let mut at = doc.get_node(target).and_then(|n| n.parent);
        let mut under_root = !root_is_element;
        while let Some(p) = at {
            if Some(p) == root && root_is_element {
                under_root = true;
                break;
            }
            if doc.get_node(p).is_some_and(|n| n.is_element()) {
                ancestors.push(p);
            }
            at = doc.get_node(p).and_then(|n| n.parent);
        }
        let connected = doc.get_node(target).is_some() && under_root;
        (connected, root_is_element, root_rect, border_box(doc, target), ancestors)
    });
    let [rx, ry, rw, rh] = root_rect;
    let px = |m: Margin, of: f64| match m {
        Margin::Px(x) => x,
        Margin::Percent(p) => of * p / 100.0,
    };
    let (mt, mr, mb, ml) = (px(margin[0], rh), px(margin[1], rw), px(margin[2], rh), px(margin[3], rw));
    let root_bounds = [rx - ml, ry - mt, (rw + ml + mr).max(0.0), (rh + mt + mb).max(0.0)];
    if !connected {
        return (bounding, root_bounds, [0.0; 4], false);
    }
    let mut rect = Some(bounding);
    for a in ancestors {
        let Some(r) = rect else { break };
        if clips(a) {
            rect = intersect(r, dom::with_document_quiet(|doc| padding_box(doc, a)));
        }
    }
    let _ = root_is_element;
    match rect.and_then(|r| intersect(r, root_bounds)) {
        Some(i) => (bounding, root_bounds, i, true),
        None => (bounding, root_bounds, [0.0; 4], false),
    }
}

/// Once a frame (observers.rs `deliver`, after the layout pass): the intersections computed, the changes queued, and
/// each observer with queued entries called.
pub fn update() {
    if OBSERVERS.with(|o| o.borrow().iter().all(|o| o.as_ref().is_none_or(|o| o.targets.is_empty() && o.queued.is_empty()))) {
        return;
    }
    let _op = objects::Op::enter();
    // Style and layout first: a target added this frame has no box until they run.
    dom::resolve_layout();
    let time = crate::timers::now_ms();
    let count = OBSERVERS.with(|o| o.borrow().len());
    for i in 0..count {
        let Some((root, margin, thresholds, targets)) = OBSERVERS.with(|o| {
            o.borrow().get(i).and_then(|o| o.as_ref()).map(|obs| (obs.root, obs.margin, obs.thresholds.clone(), obs.targets.clone()))
        }) else { continue };
        let mut changes = Vec::new();
        for (target, last) in targets {
            let (bounding, root_bounds, intersection, is_intersecting) = observe_one(root, &margin, target);
            let area = bounding[2] * bounding[3];
            let ratio = if !is_intersecting { 0.0 } else if area > 0.0 { (intersection[2] * intersection[3] / area).min(1.0) } else { 1.0 };
            let index = thresholds.iter().position(|t| *t > ratio).unwrap_or(thresholds.len());
            if last != Some((index, is_intersecting)) {
                changes.push((target, (index, is_intersecting), Entry { time, root_bounds, bounding, intersection, is_intersecting, ratio, target }));
            }
        }
        OBSERVERS.with(|o| {
            if let Some(Some(obs)) = o.borrow_mut().get_mut(i) {
                for (target, state, entry) in changes {
                    if let Some(slot) = obs.targets.iter_mut().find(|(t, _)| *t == target) {
                        slot.1 = Some(state);
                        obs.queued.push(entry);
                    }
                }
            }
        });
    }
    for i in 0..count {
        let due = OBSERVERS.with(|o| {
            let mut o = o.borrow_mut();
            let obs = o.get_mut(i)?.as_mut()?;
            if obs.queued.is_empty() {
                return None;
            }
            Some((obs.callback, obs.handle, std::mem::take(&mut obs.queued)))
        });
        let Some((callback, handle, entries)) = due else { continue };
        let list = entry_list(entries);
        if abi::call_closure(callback, &[list, Value::Object(handle)]).is_err() {
            dom::report_exception("an IntersectionObserver callback");
        }
    }
}
