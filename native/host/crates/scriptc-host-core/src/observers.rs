//! `ResizeObserver` and `MutationObserver` natively, answered as a browser answers them:
//! - `new ResizeObserver(callback)`; `observe(target)`, `unobserve(target)`, `disconnect()`. Once a frame, after the
//!   frame's callbacks and a layout pass ([`deliver`]), every observed element whose content box changed since its last
//!   delivery (or was just observed) becomes an entry `{ target, contentRect }` (`x`, `y`, `width`, `height`, `top`,
//!   `left`, `right`, `bottom`: the content box in CSS px, its origin at the padding edge), and each observer with
//!   entries is called with `(entries, observer)`. `borderBoxSize` / `contentBoxSize` are not here yet.
//! - `new MutationObserver(callback)`; `observe(target, options)`, `disconnect()`, `takeRecords()`. Once a frame, an
//!   observer is called with `(records, observer)` when changes it observes were made since its last delivery: one
//!   record per change (dom.rs queues them while an observer wants records), as a browser's, each with `type`
//!   (`attributes`, `childList`, `characterData`), `target`, `addedNodes`, `removedNodes`, `previousSibling`,
//!   `nextSibling`, `attributeName`, `attributeNamespace` (null) and `oldValue` (when `attributeOldValue` or
//!   `characterDataOldValue` asked for it; a style property written is a `style` record whose old value is null). The
//!   options narrow them as a browser's do: `childList`, `attributes` (with `attributeFilter`), `characterData`,
//!   `subtree` (the target's ancestors at the change). An observe with none of the three kinds observes all three (a
//!   browser throws there; the host kept such callers working when it delivered empty lists).

use std::cell::RefCell;

use blitz_dom::NodeId;

use crate::objects::{self, Value};
use crate::{abi, dom, values};

struct Observer {
    resize: bool,
    /// The compiled callback (one count held).
    callback: u64,
    /// The observer's own host object (one count held: a delivery passes it, so it lives with the page).
    handle: u64,
    /// Observed elements; for a ResizeObserver, the content box last delivered (None: not yet delivered).
    targets: Vec<(NodeId, Option<[f32; 4]>)>,
    /// For a MutationObserver: the document's mutation count at the last delivery (or at observe).
    seen: u64,
    /// For a MutationObserver: each observed node's options (the same nodes as `targets`).
    options: Vec<(NodeId, MutationOptions)>,
}

/// A MutationObserver's options for one observed node.
#[derive(Clone, Debug, Default)]
struct MutationOptions {
    child_list: bool,
    attributes: bool,
    character_data: bool,
    subtree: bool,
    attribute_old_value: bool,
    character_data_old_value: bool,
    attribute_filter: Option<Vec<String>>,
}

impl MutationOptions {
    fn read(v: Option<&Value>) -> MutationOptions {
        let Some(Value::Object(r)) = v else { return MutationOptions { child_list: true, attributes: true, character_data: true, ..Default::default() } };
        let flag = |name: &str| objects::get(*r, name).ok().filter(|v| !matches!(v, Value::Undefined));
        let on = |v: &Option<Value>| v.as_ref().is_some_and(values::truthy);
        let (child_list, attributes, character_data) = (flag("childList"), flag("attributes"), flag("characterData"));
        let (subtree, attribute_old, data_old) = (flag("subtree"), flag("attributeOldValue"), flag("characterDataOldValue"));
        let filter = match flag("attributeFilter") {
            Some(Value::Object(list)) => {
                let length = match objects::get(list, "length") { Ok(Value::Number(n)) => n as usize, _ => 0 };
                Some((0..length).filter_map(|i| match objects::get(list, &i.to_string()) { Ok(Value::Str(s)) => Some(s), _ => None }).collect::<Vec<_>>())
            }
            _ => None,
        };
        // attributeOldValue or attributeFilter imply attributes, and characterDataOldValue characterData, when absent.
        let mut o = MutationOptions {
            child_list: on(&child_list),
            attributes: if attributes.is_some() { on(&attributes) } else { attribute_old.is_some() || filter.is_some() },
            character_data: if character_data.is_some() { on(&character_data) } else { data_old.is_some() },
            subtree: on(&subtree),
            attribute_old_value: on(&attribute_old),
            character_data_old_value: on(&data_old),
            attribute_filter: filter,
        };
        if !o.child_list && !o.attributes && !o.character_data {
            o.child_list = true;
            o.attributes = true;
            o.character_data = true;
        }
        o
    }
    /// Whether a record of this observation's node or subtree is reported, and with its old value.
    fn reports(&self, node: NodeId, record: &dom::MutationRecord) -> Option<bool> {
        if record.target != node && !(self.subtree && record.path.contains(&node)) {
            return None;
        }
        match &record.kind {
            dom::RecordKind::Attributes { name, .. } => (self.attributes && self.attribute_filter.as_ref().is_none_or(|f| f.iter().any(|a| a == name))).then_some(self.attribute_old_value),
            dom::RecordKind::ChildList { .. } => self.child_list.then_some(false),
            dom::RecordKind::CharacterData { .. } => self.character_data.then_some(self.character_data_old_value),
        }
    }
}

/// The records after `seen` an observer with `options` reports, each with whether its old value is given.
fn reported(options: &[(NodeId, MutationOptions)], seen: u64) -> Vec<(dom::MutationRecord, bool)> {
    if options.is_empty() {
        return Vec::new();
    }
    dom::mutation_records_after(seen)
        .into_iter()
        .filter_map(|r| {
            // Reported once, with the old value when any of its observations asks for it (a browser merges them so).
            let mut old = None;
            for (node, o) in options {
                if let Some(with_old) = o.reports(*node, &r) {
                    old = Some(old.unwrap_or(false) || with_old);
                }
            }
            old.map(|with_old| (r, with_old))
        })
        .collect()
}

/// A MutationRecord object.
fn record_object(record: &dom::MutationRecord, with_old: bool) -> Value {
    let node = |n: Option<NodeId>| n.map_or(Value::Null, |n| Value::Object(objects::node_ref(n)));
    let list = |nodes: &[NodeId]| values::new_array(&nodes.iter().map(|n| Value::Object(objects::node_ref(*n))).collect::<Vec<_>>());
    let (kind, added, removed, previous, next, name, old) = match &record.kind {
        dom::RecordKind::Attributes { name, old } => ("attributes", list(&[]), list(&[]), None, None, Some(name.clone()), old.clone()),
        dom::RecordKind::ChildList { added, removed, previous, next } => ("childList", list(added), list(removed), *previous, *next, None, None),
        dom::RecordKind::CharacterData { old } => ("characterData", list(&[]), list(&[]), None, None, None, old.clone()),
    };
    let object = values::new_object();
    if let Value::Object(o) = object {
        let _ = values::set(o, "type", Value::Str(kind.to_string()));
        let _ = values::set(o, "target", Value::Object(objects::node_ref(record.target)));
        let _ = values::set(o, "addedNodes", added);
        let _ = values::set(o, "removedNodes", removed);
        let _ = values::set(o, "previousSibling", node(previous));
        let _ = values::set(o, "nextSibling", node(next));
        let _ = values::set(o, "attributeName", name.map_or(Value::Null, Value::Str));
        let _ = values::set(o, "attributeNamespace", Value::Null);
        let _ = values::set(o, "oldValue", if with_old { old.map_or(Value::Null, Value::Str) } else { Value::Null });
    }
    object
}

/// Whether any MutationObserver observes a node: dom.rs queues records only then.
pub fn wants_records() -> bool {
    OBSERVERS.with(|o| match o.try_borrow() {
        Ok(o) => o.iter().flatten().any(|obs| !obs.resize && !obs.options.is_empty()),
        // Being changed (an observe or a delivery's bookkeeping): keep the record.
        Err(_) => true,
    })
}

/// Drops the records every MutationObserver has had (all of them when none observes).
fn trim_records() {
    let oldest = OBSERVERS.with(|o| o.borrow().iter().flatten().filter(|obs| !obs.resize && !obs.options.is_empty()).map(|obs| obs.seen).min());
    dom::drop_mutation_records(oldest.unwrap_or(u64::MAX));
}

thread_local! {
    static OBSERVERS: RefCell<Vec<Option<Observer>>> = const { RefCell::new(Vec::new()) };
}

/// `new ResizeObserver(callback)` / `new MutationObserver(callback)`: the observer's index, for its host object.
pub fn construct(resize: bool, args: &[Value]) -> Result<u32, String> {
    let Some(Value::Closure(callback)) = args.first() else {
        let name = if resize { "ResizeObserver" } else { "MutationObserver" };
        return Err(format!("Failed to construct '{name}': parameter 1 is not of type 'Function'."));
    };
    abi::closure_retain(*callback);
    Ok(OBSERVERS.with(|o| {
        let mut o = o.borrow_mut();
        o.push(Some(Observer { resize, callback: *callback, handle: 0, targets: Vec::new(), seen: 0, options: Vec::new() }));
        o.len() as u32 - 1
    }))
}

/// The observer's host object, once made (deliveries pass it as the callback's second argument).
pub fn set_handle(id: u32, handle: u64) {
    OBSERVERS.with(|o| {
        if let Some(Some(obs)) = o.borrow_mut().get_mut(id as usize) {
            objects::retain(handle);
            obs.handle = handle;
        }
    });
}

pub fn has_method(resize: bool, name: &str) -> bool {
    if resize { matches!(name, "observe" | "unobserve" | "disconnect") } else { matches!(name, "observe" | "disconnect" | "takeRecords") }
}

/// `observer.name(...)`.
pub fn call(id: u32, name: &str, args: &[Value]) -> Result<Value, String> {
    let target = args.first().and_then(|v| match v {
        Value::Object(r) => objects::node_of(*r),
        _ => None,
    });
    let now = dom::mutation_count();
    let options = if name == "observe" { Some(MutationOptions::read(args.get(1))) } else { None };
    // takeRecords: the records this observer would be called with next, taken now.
    if name == "takeRecords" {
        let (options, seen) = OBSERVERS.with(|o| o.borrow().get(id as usize).and_then(|o| o.as_ref()).map(|obs| (obs.options.clone(), obs.seen))).unwrap_or_default();
        let records = reported(&options, seen);
        OBSERVERS.with(|o| {
            if let Some(Some(obs)) = o.borrow_mut().get_mut(id as usize) {
                obs.seen = now;
            }
        });
        trim_records();
        return Ok(values::new_array(&records.iter().map(|(r, old)| record_object(r, *old)).collect::<Vec<_>>()));
    }
    let result = OBSERVERS.with(|o| {
        let mut o = o.borrow_mut();
        let Some(Some(obs)) = o.get_mut(id as usize) else { return Ok(Value::Undefined) };
        match name {
            "observe" => {
                let kind = if obs.resize { "ResizeObserver" } else { "MutationObserver" };
                let target = target.ok_or_else(|| format!("Failed to execute 'observe' on '{kind}': parameter 1 is not of type '{}'.", if obs.resize { "Element" } else { "Node" }))?;
                if !obs.targets.iter().any(|(t, _)| *t == target) {
                    obs.targets.push((target, None));
                }
                if !obs.resize {
                    // A node observed again takes its new options (a browser replaces the registration).
                    obs.options.retain(|(t, _)| *t != target);
                    obs.options.push((target, options.clone().unwrap_or_default()));
                    if obs.options.len() == 1 {
                        obs.seen = now;
                    }
                }
                Ok(Value::Undefined)
            }
            "unobserve" => {
                if let Some(target) = target {
                    obs.targets.retain(|(t, _)| *t != target);
                }
                Ok(Value::Undefined)
            }
            "disconnect" => {
                obs.targets.clear();
                obs.options.clear();
                obs.seen = now;
                Ok(Value::Undefined)
            }
            other => Err(format!("{other} is not a function")),
        }
    });
    if name == "disconnect" {
        trim_records();
    }
    result
}

fn rect_object([x, y, w, h]: [f32; 4]) -> Value {
    let rect = values::new_object();
    if let Value::Object(r) = rect {
        for (k, v) in [("x", x), ("y", y), ("width", w), ("height", h), ("left", x), ("top", y), ("right", x + w), ("bottom", y + h)] {
            let _ = values::set(r, k, Value::Number(f64::from(v)));
        }
    }
    rect
}

/// Once a frame (window.rs, after the frame's callbacks): the observers with something to report are called.
pub fn deliver() {
    // SCRIPTC_HOST_TRACE_CALLS counts the window's frames here (once each, after its callbacks).
    abi::calls::frame();
    deliver_observers();
    // IntersectionObservers after the layout the delivery above resolved (intersections.rs).
    crate::intersections::update();
}

/// The same delivery before a frame's paint events (timers.rs `run_frames`), as a browser delivers mutation records and
/// resize observations before its paint: a drawable canvas's paint then sees what the observers reacted to. The
/// window's own delivery after the frame then reports only what changed since (a paint listener's writes).
pub fn deliver_before_paint() {
    deliver_observers();
}

fn deliver_observers() {
    let _trace = abi::calls::span(|| "observers deliver".to_string());
    // One operation: the entries made here drop their own counts when it ends (the callback's arguments hold them).
    let _op = objects::Op::enter();
    let count = OBSERVERS.with(|o| o.borrow().len());
    if count == 0 {
        return;
    }
    dom::resolve_layout();
    let mutations = dom::mutation_count();
    for i in 0..count {
        // What this observer reports, recorded as delivered.
        let due = OBSERVERS.with(|o| {
            let mut o = o.borrow_mut();
            let obs = o.get_mut(i)?.as_mut()?;
            if obs.resize {
                let mut changed = Vec::new();
                for (target, last) in obs.targets.iter_mut() {
                    let Some(now) = dom::content_box(*target) else { continue };
                    if *last != Some(now) {
                        *last = Some(now);
                        changed.push((*target, now));
                    }
                }
                (!changed.is_empty()).then_some((obs.callback, obs.handle, Some(Ok(changed))))
            } else {
                let options = obs.options.clone();
                let seen = obs.seen;
                obs.seen = mutations;
                Some((obs.callback, obs.handle, Some(Err((options, seen)))))
            }
        });
        let Some((callback, handle, changed)) = due else { continue };
        // A MutationObserver's records since its last delivery, read once the observer list is not borrowed.
        let changed = match changed {
            Some(Err((options, seen))) => {
                let records = reported(&options, seen);
                if records.is_empty() {
                    continue;
                }
                Some(Err(records))
            }
            Some(Ok(entries)) => Some(Ok(entries)),
            None => None,
        };
        let list = match changed {
            Some(Err(records)) => values::new_array(&records.iter().map(|(r, old)| record_object(r, *old)).collect::<Vec<_>>()),
            Some(Ok(changed)) => {
                let entries: Vec<Value> = changed.into_iter().map(|(target, rect)| {
                    let entry = values::new_object();
                    if let Value::Object(e) = entry {
                        let _ = values::set(e, "target", Value::Object(objects::node_ref(target)));
                        let _ = values::set(e, "contentRect", rect_object(rect));
                    }
                    entry
                }).collect();
                values::new_array(&entries)
            }
            None => values::new_array(&[]),
        };
        let name = if OBSERVERS.with(|o| o.borrow().get(i).and_then(|o| o.as_ref()).is_some_and(|o| o.resize)) { "ResizeObserver" } else { "MutationObserver" };
        if abi::call_closure(callback, &[list, Value::Object(handle)]).is_err() {
            eprintln!("{name} callback threw");
        }
    }
    trim_records();
}
