//! Shadow DOM on the host's side: `attachShadow`, the ShadowRoot a page sees, retargeting, and an event's path through
//! shadow trees. blitz-dom's shadow.rs holds the trees (a ShadowRoot is a wrapper element there) and their styles.
//!
//! Not here, and said once in the log when a page asks: slots with content, `adoptedStyleSheets`, `delegatesFocus`,
//! manual slot assignment.

use super::{Dom, Target, Value, dom_exception, node_value, objects, truthy, with, with_quiet};
use blitz_dom::NodeId;
use std::cell::RefCell;

/// The HTML elements that can have a shadow root, besides custom elements.
const HOSTS: &[&str] = &[
    "article", "aside", "blockquote", "body", "div", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "main", "nav", "p", "section", "span",
];

/// What a ShadowRoot has besides Node's methods (and the ParentNode ones among them).
pub const ROOT_METHODS: &[&str] = &["getElementById", "querySelector", "querySelectorAll", "elementFromPoint", "elementsFromPoint", "getSelection", "getAnimations"];
/// ChildNode's methods, which a ShadowRoot lacks.
pub const NOT_ROOT_METHODS: &[&str] = &["remove", "before", "after", "replaceWith"];

/// The events of the user agent that go on from a shadow root to its host.
pub const COMPOSED: &[&str] = &[
    "click", "auxclick", "dblclick", "contextmenu", "mousedown", "mouseup", "mousemove", "mouseover", "mouseout", "pointerdown", "pointerup", "pointermove",
    "pointerover", "pointerout", "pointercancel", "gotpointercapture", "lostpointercapture", "wheel", "touchstart", "touchmove", "touchend", "touchcancel",
    "keydown", "keyup", "keypress", "focus", "blur", "focusin", "focusout", "beforeinput", "input", "copy", "cut", "paste", "beforecopy", "beforecut",
    "beforepaste", "compositionstart", "compositionupdate", "compositionend", "dragstart", "drag", "dragenter", "dragover", "dragleave", "drop", "dragend",
];
/// FocusEvents, which have a relatedTarget.
pub const FOCUS: &[&str] = &["focus", "blur", "focusin", "focusout"];

thread_local! {
    static SAID: RefCell<Vec<&'static str>> = const { RefCell::new(Vec::new()) };
}

/// Says once that something of shadow DOM is missing.
fn missing(what: &'static str) {
    SAID.with(|said| {
        let mut said = said.borrow_mut();
        if !said.contains(&what) {
            said.push(what);
            eprintln!("scriptc-host: {what} is not supported: a shadow root here works without it");
        }
    });
}

impl Dom {
    pub(super) fn is_shadow_root(&self, id: NodeId) -> bool {
        self.doc.get_node(id).is_some_and(|n| n.tree().has_shadow_roots() && n.shadow_root_data().is_some())
    }
    /// A DocumentFragment (a ShadowRoot is one), whose children go where it is inserted.
    pub(super) fn inserts_children(&self, id: NodeId) -> bool {
        super::selection::is_fragment(id) || self.is_shadow_root(id)
    }
    /// The parent in the composed tree: a ShadowRoot's is its host.
    pub(super) fn up(&self, id: NodeId) -> Option<NodeId> {
        self.doc.get_node(id)?.composed_parent().map(|p| p.id)
    }
    /// The element that holds the node's children: for a shadow host, the detached one its light children live under.
    pub(super) fn holder(&self, id: NodeId) -> NodeId {
        let light = self.doc.get_node(id).and_then(|n| n.own_shadow_root()).and_then(|r| r.shadow_root_data()).map(|data| data.light);
        light.unwrap_or(id)
    }
    /// Whether an ancestor's own shadow tree is shown in the node's place (no slot takes light children).
    pub(super) fn in_light_children(&self, id: NodeId) -> bool {
        let mut at = self.doc.get_node(id).filter(|n| n.tree().has_shadow_roots());
        while let Some(n) = at {
            if n.light_children_of().is_some() {
                return true;
            }
            at = n.parent.and_then(|p| self.doc.get_node(p));
        }
        false
    }
    /// The top of the node's own tree: the document, a ShadowRoot, or the top of a detached tree.
    pub(super) fn tree_root(&self, mut id: NodeId) -> NodeId {
        while let Some(p) = self.parent(id) {
            id = p;
        }
        id
    }
    /// The rendered nodes below `root` in order, shadow trees included and light children that no slot takes left out.
    pub(super) fn rendered_descendants(&self, root: NodeId) -> Vec<NodeId> {
        let children = |id: NodeId| self.doc.get_node(id).map(|n| n.children.to_vec()).unwrap_or_default();
        let mut out = Vec::new();
        let mut stack: Vec<NodeId> = children(root).into_iter().rev().collect();
        while let Some(n) = stack.pop() {
            if !self.is_shadow_root(n) {
                out.push(n);
            }
            stack.extend(children(n).into_iter().rev());
        }
        out
    }
    /// `el.shadowRoot`: null for a closed one.
    pub(super) fn open_shadow_root(&self, id: NodeId) -> Option<NodeId> {
        self.doc.get_node(id)?.own_shadow_root().filter(|r| r.shadow_root_data().is_some_and(|data| data.open)).map(|r| r.id)
    }
    fn holds(&self, root: NodeId, node: NodeId) -> bool {
        std::iter::successors(Some(node), |n| self.up(*n)).any(|n| n == root)
    }
    /// DOM's "retarget `a` against `b`": `a`, or the host that stands for it outside the shadow trees `b` is not in.
    pub(super) fn retarget(&self, mut a: NodeId, b: Option<NodeId>) -> NodeId {
        loop {
            let root = self.tree_root(a);
            if !self.is_shadow_root(root) || b.is_some_and(|b| self.holds(root, b)) {
                return a;
            }
            let Some(host) = self.up(root) else { return a };
            a = host;
        }
    }
    /// The focused element as `document.activeElement` or a ShadowRoot's shows it.
    pub(super) fn active_element(&self, scope: NodeId) -> Option<NodeId> {
        let focused = self.doc.focus_owner().filter(|f| self.is_element(*f))?;
        let seen = self.retarget(focused, Some(scope));
        (self.tree_root(seen) == self.tree_root(scope)).then_some(seen)
    }
}

/// Where an event goes on its way: the node, what its target and relatedTarget are there, and whether it is a target.
#[derive(Clone, Copy)]
pub struct Step {
    pub at: Target,
    pub target: Target,
    pub related: Option<NodeId>,
    pub at_target: bool,
}

/// The path of an event at `n` (DOM's dispatch, without slots): up the tree, out of a shadow root to its host when the
/// event is composed, and to the window. Empty when a relatedTarget in the same shadow tree keeps it from leaving.
pub fn path(d: &Dom, n: NodeId, related: Option<NodeId>, composed: bool) -> Vec<Step> {
    if d.doc.get_node(n).is_some_and(|n| !n.tree().has_shadow_roots()) {
        let target = Target::Node(n);
        let mut steps = Vec::with_capacity(32);
        let mut at = Some(n);
        while let Some(p) = at {
            steps.push(Step { at: Target::Node(p), target, related, at_target: p == n });
            at = d.doc.get_node(p).and_then(|p| p.parent);
        }
        if steps.last().is_some_and(|last| last.at == Target::Node(d.root())) {
            steps.push(Step { at: Target::Window, target, related, at_target: false });
        }
        return steps;
    }
    let related_at = |b: NodeId| related.map(|r| d.retarget(r, Some(b)));
    if related_at(n) == Some(n) && related != Some(n) {
        return Vec::new();
    }
    let mut steps = vec![Step { at: Target::Node(n), target: Target::Node(n), related: related_at(n), at_target: true }];
    let (mut target, first_root, mut at) = (n, d.tree_root(n), n);
    loop {
        let root = d.is_shadow_root(at);
        if root && !composed && at == first_root {
            return steps;
        }
        let Some(p) = d.up(at) else { break };
        let related = related_at(p);
        // Out of the target's shadow tree, the host is the target.
        if root && d.tree_root(target) == at {
            if related == Some(p) {
                return steps;
            }
            target = p;
            steps.push(Step { at: Target::Node(p), target: Target::Node(p), related, at_target: true });
        } else {
            steps.push(Step { at: Target::Node(p), target: Target::Node(target), related, at_target: false });
        }
        at = p;
    }
    if at == d.root() {
        let related = related.map(|r| d.retarget(r, None));
        steps.push(Step { at: Target::Window, target: Target::Node(target), related, at_target: false });
    }
    steps
}

/// `composedPath()` from `current`: without what is inside a closed shadow root that `current` is not in.
pub fn composed_path(d: &Dom, steps: &[Step], current: Option<Target>) -> Vec<Target> {
    let from = match current {
        Some(Target::Node(n)) => Some(n),
        _ => None,
    };
    let hidden = |n: NodeId| {
        std::iter::successors(Some(n), |n| d.up(*n))
            .filter(|r| d.doc.get_node(*r).and_then(|r| r.shadow_root_data()).is_some_and(|data| !data.open))
            .any(|r| from.is_none_or(|from| !d.holds(r, from)))
    };
    steps.iter().map(|s| s.at).filter(|t| !matches!(t, Target::Node(n) if d.doc.get_node(*n).is_some_and(|n| n.tree().has_shadow_roots()) && hidden(*n))).collect()
}

/// `elementsFromPoint` on a document or a ShadowRoot: each element as that tree shows it, once.
pub fn seen_from(scope: NodeId, found: Vec<NodeId>) -> Vec<NodeId> {
    with_quiet(|d| {
        let mut out: Vec<NodeId> = found.into_iter().map(|n| d.retarget(n, Some(scope))).collect();
        out.dedup();
        out
    })
}

/// `el.attachShadow({ mode })`.
pub fn attach(n: NodeId, init: Option<&Value>) -> Result<Value, String> {
    let of = |name: &str| match init {
        Some(Value::Object(r)) => objects::get(*r, name).ok().filter(|v| !matches!(v, Value::Undefined)),
        _ => None,
    };
    const CALL: &str = "Failed to execute 'attachShadow' on 'Element': ";
    let Some(mode) = of("mode").map(|v| objects::to_display(&v)) else {
        return Err(format!("{CALL}{}", if matches!(init, Some(Value::Object(_))) { "Failed to read the 'mode' property from 'ShadowRootInit': Required member is undefined." } else { "1 argument required, but only 0 present." }));
    };
    if !matches!(mode.as_str(), "open" | "closed") {
        return Err(format!("{CALL}Failed to read the 'mode' property from 'ShadowRootInit': The provided value '{mode}' is not a valid enum value of type ShadowRootMode."));
    }
    if of("delegatesFocus").is_some_and(|v| truthy(&v)) {
        missing("attachShadow's delegatesFocus");
    }
    if of("slotAssignment").is_some_and(|v| objects::to_display(&v) == "manual") {
        missing("attachShadow's slotAssignment: \"manual\"");
    }
    let root = with(|d| {
        let tag = d.tag(n).unwrap_or_default();
        if !d.is_html(n) || !(tag.contains('-') || HOSTS.contains(&tag.as_str())) {
            return Err(dom_exception("NotSupportedError", format!("{CALL}This element does not support attachShadow")));
        }
        if d.node(n)?.own_shadow_root().is_some() {
            return Err(dom_exception("NotSupportedError", format!("{CALL}Shadow root cannot be created on a host which already hosts a shadow tree.")));
        }
        Ok(d.mutate().attach_shadow(n, mode == "open"))
    })?;
    super::repaint();
    Ok(node_value(Some(root)))
}

/// A ShadowRoot's members that an element (which stands for it) answers otherwise.
pub fn get(n: NodeId, name: &str) -> Option<Value> {
    Some(match name {
        "nodeType" => Value::Number(11.0),
        "nodeName" => Value::Str("#document-fragment".into()),
        "host" => node_value(with_quiet(|d| d.up(n))),
        "mode" => Value::Str(with_quiet(|d| if d.doc.get_node(n).and_then(|r| r.shadow_root_data()).is_some_and(|data| data.open) { "open" } else { "closed" }).into()),
        "activeElement" => node_value(with_quiet(|d| d.active_element(n))),
        "delegatesFocus" => Value::Bool(false),
        "slotAssignment" => Value::Str("named".into()),
        "fullscreenElement" | "pointerLockElement" | "parentNode" | "parentElement" | "nextSibling" | "previousSibling" => Value::Null,
        "adoptedStyleSheets" => {
            missing("adoptedStyleSheets of a ShadowRoot");
            return None;
        }
        "tagName" | "localName" | "id" | "className" | "classList" | "style" | "dataset" | "attributes" | "shadowRoot" | "outerHTML" | "namespaceURI" => Value::Undefined,
        _ => return None,
    })
}
