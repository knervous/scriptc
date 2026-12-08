//! [fork] Shadow DOM: shadow roots without slots.
//!
//! [`Node::children`] stays the tree that is rendered. A shadow host's only child there is a wrapper element
//! ([`SHADOW_ROOT_TAG`], `display: contents`) that stands for its ShadowRoot, and the wrapper's children are the
//! root's. The host's own ("light") children live under a detached element, so they get no boxes, as in a browser
//! when no slot takes them. The DOM's view of a node's children is [`Node::dom_child_ids`].
//!
//! Styles are Stylo's own shadow scopes: a root's `<style>` and `<link>` sheets make one [`AuthorStyles`], which the
//! rule collector takes for the elements inside and for `:host`; the document's author rules stay out, and inherited
//! values and custom properties come in through the wrapper. `:host-context()`, which Stylo lacks, is rewritten to a
//! custom state of the host ([`rewrite_host_context`]).

use std::collections::BTreeMap;
use std::sync::Mutex;

use blitz_traits::node_id::NodeId;
use markup5ever::{LocalName, QualName, ns};
use selectors::SelectorList;
use selectors::context::{MatchingContext, MatchingForInvalidation, MatchingMode, NeedsSelectorFlags, SelectorCaches};
use smallvec::SmallVec;
use style::author_styles::AuthorStyles;
use style::context::QuirksMode;
use style::invalidation::element::restyle_hints::RestyleHint;
use style::selector_parser::{SelectorImpl, SelectorParser};
use style::stylesheets::{CustomMediaMap, DocumentStyleSheet};
use style::stylist::CascadeData;

use crate::node::{Node, SpecialElementData};
use crate::{BaseDocument, DocumentMutator};

/// The wrapper element's name (the user agent sheet gives it `display: contents`).
pub const SHADOW_ROOT_TAG: &str = "scriptw-shadow-root";
/// The custom states `:host-context()` becomes.
const CONTEXT_STATE: &str = "scriptw-host-context-";

/// Says once what of shadow DOM a page asks for and does not get.
pub(crate) fn missing(what: &'static str) {
    static SAID: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());
    let mut said = SAID.lock().unwrap_or_else(|e| e.into_inner());
    if !said.contains(&what) {
        said.push(what);
        eprintln!("scriptw: shadow DOM: {what}");
    }
}

/// What a wrapper element holds for its ShadowRoot.
pub struct ShadowRootData {
    /// The detached element the host's own children live under.
    pub light: NodeId,
    /// `mode: "open"`.
    pub open: bool,
    /// The root's sheets by owner node, in the order the document keeps its own (by node id).
    sheets: BTreeMap<NodeId, DocumentStyleSheet>,
    styles: AuthorStyles<DocumentStyleSheet>,
    /// The root has had a `<slot>`.
    slotted: bool,
    /// The sheets changed (or what their media queries answer) since `styles` was made.
    stale: bool,
    /// The arguments of `:host-context()` in the root's sheets, by the number in their state's name.
    contexts: Vec<(String, Option<SelectorList<SelectorImpl>>)>,
}

impl Node {
    /// What the node holds as the wrapper that stands for a ShadowRoot.
    pub fn shadow_root_data(&self) -> Option<&ShadowRootData> {
        match &self.element_data()?.special_data {
            SpecialElementData::ShadowRoot(data) => Some(data),
            _ => None,
        }
    }

    fn shadow_root_data_mut(&mut self) -> Option<&mut ShadowRootData> {
        match &mut self.element_data_mut()?.special_data {
            SpecialElementData::ShadowRoot(data) => Some(data),
            _ => None,
        }
    }

    /// The wrapper of the node's own ShadowRoot (the node is a shadow host).
    #[inline]
    pub fn own_shadow_root(&self) -> Option<&Node> {
        if !self.tree().has_shadow_roots() {
            return None;
        }
        let first = self.with(*self.children.first()?);
        first.shadow_root_data().is_some().then_some(first)
    }

    /// The host whose light children live under this node.
    #[inline]
    pub fn light_children_of(&self) -> Option<NodeId> {
        match &self.element_data()?.special_data {
            SpecialElementData::LightChildren(host) => Some(*host),
            _ => None,
        }
    }

    /// The wrapper of the ShadowRoot the node is in.
    #[inline]
    pub fn containing_shadow_root(&self) -> Option<&Node> {
        if !self.tree().has_shadow_roots() {
            return None;
        }
        let mut at = self.composed_parent();
        while let Some(node) = at {
            if node.shadow_root_data().is_some() {
                return Some(node);
            }
            at = node.composed_parent();
        }
        None
    }

    /// The parent in the composed tree: a ShadowRoot's is its host, a light child's is the host it belongs to.
    pub fn composed_parent(&self) -> Option<&Node> {
        let parent = self.with(self.parent?);
        match parent.light_children_of() {
            Some(host) => self.tree().get(host),
            None => Some(parent),
        }
    }

    /// The children the DOM shows: a shadow host's are its light children.
    pub fn dom_child_ids(&self) -> &[NodeId] {
        match self.own_shadow_root().and_then(Node::shadow_root_data) {
            Some(data) => &self.with(data.light).children,
            None => &self.children,
        }
    }

    pub(crate) fn shadow_cascade_data(&self) -> Option<&CascadeData> {
        self.shadow_root_data().map(|data| &*data.styles.data)
    }

    /// Whether the host has the state that stands for a `:host-context()` of its root: it or an ancestor of it, through
    /// every shadow root above, matches the argument.
    pub(crate) fn has_host_context(&self, state: &str) -> bool {
        let Some(index) = state.strip_prefix(CONTEXT_STATE).and_then(|n| n.parse::<usize>().ok()) else { return false };
        let data = self.own_shadow_root().and_then(Node::shadow_root_data);
        let Some((_, Some(selectors))) = data.and_then(|d| d.contexts.get(index)) else { return false };
        let mut at = Some(self);
        while let Some(node) = at {
            if node.shadow_root_data().is_none() && node.matches_selector_raw(selectors) {
                return true;
            }
            at = node.composed_parent();
        }
        false
    }
}

impl DocumentMutator<'_> {
    /// `host.attachShadow({ mode })`: the new ShadowRoot's wrapper. The host must not have one already.
    pub fn attach_shadow(&mut self, host: NodeId, open: bool) -> NodeId {
        let name = |tag: &str| QualName::new(None, ns!(html), LocalName::from(tag));
        self.doc.nodes.note_shadow_root();
        let light = self.create_element(name("div"), vec![]);
        if let Some(element) = self.doc.nodes[light].element_data_mut() {
            element.special_data = SpecialElementData::LightChildren(host);
        }
        let children = self.doc.nodes[host].children.to_vec();
        self.append_children(light, &children);
        let root = self.create_element(name(SHADOW_ROOT_TAG), vec![]);
        if let Some(element) = self.doc.nodes[root].element_data_mut() {
            element.special_data = SpecialElementData::ShadowRoot(Box::new(ShadowRootData {
                light,
                open,
                slotted: false,
                sheets: BTreeMap::new(),
                styles: AuthorStyles::new(),
                stale: false,
                contexts: Vec::new(),
            }));
        }
        self.doc.shadow_hosts.push(host);
        self.append_children(host, &[root]);
        root
    }
}

impl BaseDocument {
    /// The wrapper of the ShadowRoot `node` is in.
    pub(crate) fn shadow_root_of(&self, node: NodeId) -> Option<NodeId> {
        self.nodes.get(node)?.containing_shadow_root().map(|root| root.id)
    }

    /// The text of a `<style>` as its sheet is parsed: inside a ShadowRoot, with its `:host-context()` rewritten.
    pub(crate) fn style_element_css(&mut self, node: NodeId, css: String) -> String {
        if css.contains("::slotted(") {
            missing("::slotted() matches nothing, because slots are not supported");
        }
        if css.contains("::part(") {
            missing("::part() matches nothing");
        }
        let Some(root) = self.shadow_root_of(node).filter(|_| css.contains(":host-context(")) else { return css };
        let url = self.url.url_extra_data();
        let Some(data) = self.nodes[root].shadow_root_data_mut() else { return css };
        rewrite_host_context(&css, |argument| {
            if let Some(known) = data.contexts.iter().position(|(text, _)| text == argument) {
                return known;
            }
            let selectors = SelectorParser::parse_author_origin_no_namespace(argument, &url).ok();
            if selectors.is_none() {
                eprintln!("scriptw: ':host-context({argument})' is not a selector the host supports; it matches nothing");
            }
            data.contexts.push((argument.to_string(), selectors));
            data.contexts.len() - 1
        })
    }

    /// A `<slot>` came into the document.
    pub(crate) fn note_slot(&mut self, slot: NodeId) {
        if let Some(data) = self.shadow_root_of(slot).and_then(|root| self.nodes[root].shadow_root_data_mut()) {
            data.slotted = true;
        }
    }

    /// Gives a sheet to the ShadowRoot its owner node is in.
    pub(crate) fn add_shadow_stylesheet(&mut self, root: NodeId, sheet: DocumentStyleSheet, owner: NodeId) {
        if let Some(data) = self.nodes[root].shadow_root_data_mut() {
            data.sheets.insert(owner, sheet);
            data.stale = true;
        }
        self.restyle_shadow_host(root);
    }

    /// Takes a sheet from the ShadowRoot that has it: whether one had.
    pub(crate) fn remove_shadow_stylesheet(&mut self, owner: NodeId) -> bool {
        let mut had = false;
        for root in self.shadow_root_ids() {
            let Some(data) = self.nodes[root].shadow_root_data_mut() else { continue };
            if data.sheets.remove(&owner).is_some() {
                data.stale = true;
                had = true;
                self.restyle_shadow_host(root);
            }
        }
        had
    }

    /// Every root's sheets are read again at the next resolve (the device changed, an import arrived).
    pub(crate) fn shadow_styles_changed(&mut self) {
        for root in self.shadow_root_ids() {
            let Some(data) = self.nodes[root].shadow_root_data_mut() else { continue };
            if !data.sheets.is_empty() {
                data.stale = true;
                self.restyle_shadow_host(root);
            }
        }
    }

    /// An attribute of `node` changed: the hosts below it whose sheets ask about their context restyle.
    pub(crate) fn host_context_changed(&mut self, node: NodeId) {
        for root in self.shadow_root_ids() {
            if self.nodes[root].shadow_root_data().is_none_or(|data| data.contexts.is_empty()) {
                continue;
            }
            let mut at = Some(&self.nodes[root]);
            while let Some(n) = at {
                if n.id == node {
                    self.restyle_shadow_host(root);
                    break;
                }
                at = n.composed_parent();
            }
        }
    }

    fn shadow_root_ids(&self) -> Vec<NodeId> {
        self.shadow_hosts.iter().filter_map(|host| self.nodes.get(*host)?.own_shadow_root()).map(|root| root.id).collect()
    }

    fn restyle_shadow_host(&mut self, root: NodeId) {
        if let Some(host) = self.nodes[root].parent {
            self.nodes[host].set_restyle_hint(RestyleHint::restyle_subtree());
        }
    }

    /// Makes the cascade data of the roots whose sheets changed, before the restyle that uses them.
    pub(crate) fn flush_shadow_styles(&mut self) {
        if self.shadow_hosts.is_empty() {
            return;
        }
        let nodes = &self.nodes;
        self.shadow_hosts.retain(|host| nodes.get(*host).is_some());
        let mut changed = false;
        for root in self.shadow_root_ids() {
            let Some((slotted, light)) = self.nodes[root].shadow_root_data().map(|data| (data.slotted, data.light)) else { continue };
            if slotted && !self.nodes[light].children.is_empty() {
                missing("a <slot> shows its own content, and the host's children are not shown");
            }
            let Some(data) = self.nodes[root].shadow_root_data_mut().filter(|data| data.stale) else { continue };
            let guard = self.guard.read();
            let mut styles = AuthorStyles::new();
            for sheet in data.sheets.values() {
                styles.stylesheets.append_stylesheet(None, &CustomMediaMap::default(), sheet.clone(), &guard);
            }
            styles.flush(&mut self.stylist, &guard);
            data.styles = styles;
            data.stale = false;
            changed = true;
        }
        if changed {
            self.stylist.remove_unique_author_data_cache_entries();
        }
    }

    /// `querySelector` and `querySelectorAll` in a document with shadow roots: the scope's own tree, light children
    /// included and shadow trees left out.
    pub(crate) fn select_in_tree(&self, scope: NodeId, selectors: &SelectorList<SelectorImpl>, first: bool) -> SmallVec<[NodeId; 32]> {
        use selectors::Element;
        let scope = &self.nodes[scope];
        let mut caches = SelectorCaches::default();
        let mut context = MatchingContext::new(MatchingMode::Normal, None, &mut caches, QuirksMode::NoQuirks, NeedsSelectorFlags::No, MatchingForInvalidation::No);
        let is_root = scope.shadow_root_data().is_some();
        context.scope_element = (scope.is_element() && !is_root).then(|| Element::opaque(&scope));
        context.current_host = match is_root {
            true => scope.composed_parent().map(|host| Element::opaque(&host)),
            false => scope.containing_shadow_root().and_then(Node::composed_parent).map(|host| Element::opaque(&host)),
        };
        let mut found = SmallVec::new();
        let mut stack: Vec<NodeId> = scope.dom_child_ids().iter().rev().copied().collect();
        while let Some(id) = stack.pop() {
            let node = &self.nodes[id];
            if node.is_element() && selectors::matching::matches_selector_list(selectors, &node, &mut context) {
                found.push(id);
                if first {
                    break;
                }
            }
            stack.extend(node.dom_child_ids().iter().rev().copied());
        }
        found
    }

    /// The first element with the id in the tree under `scope` (a document or a ShadowRoot with shadow roots around).
    pub fn element_by_id_in_tree(&self, scope: NodeId, id: &str) -> Option<NodeId> {
        let mut stack: Vec<NodeId> = self.nodes.get(scope)?.dom_child_ids().iter().rev().copied().collect();
        while let Some(at) = stack.pop() {
            let node = &self.nodes[at];
            if node.element_data().and_then(|e| e.id.as_ref()).is_some_and(|own| &**own == id) {
                return Some(at);
            }
            stack.extend(node.dom_child_ids().iter().rev().copied());
        }
        None
    }
}

/// `:host-context(X)` matches a host when it or an ancestor of it matches X. Stylo doesn't parse it, and
/// `:host(:is(X, X *))` is no way out: the selectors inside `:host()` may have no combinators. So it becomes
/// `:host(:state(scriptw-host-context-N))`, a state the host answers ([`Node::has_host_context`]). The state is repeated
/// as often as X has classes, attributes and pseudo-classes, so the selector keeps its specificity (one with ids or type
/// selectors does not).
fn rewrite_host_context(css: &str, mut number_of: impl FnMut(&str) -> usize) -> String {
    const START: &str = ":host-context(";
    let mut out = String::with_capacity(css.len());
    let mut rest = css;
    while let Some(at) = rest.find(START) {
        out.push_str(&rest[..at]);
        let inside = &rest[at + START.len()..];
        let Some(end) = closing_parenthesis(inside) else {
            out.push_str(&rest[at..]);
            return out;
        };
        let argument = inside[..end].trim();
        let number = number_of(argument);
        out.push_str(":host(");
        for _ in 0..class_specificity(argument).max(1) {
            out.push_str(&format!(":state({CONTEXT_STATE}{number})"));
        }
        out.push(')');
        rest = &inside[end + 1..];
    }
    out.push_str(rest);
    out
}

fn closing_parenthesis(text: &str) -> Option<usize> {
    let (mut depth, mut quote, mut escaped) = (0, None, false);
    for (i, c) in text.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        match (c, quote) {
            ('\\', _) => escaped = true,
            (c, Some(q)) if c == q => quote = None,
            (_, Some(_)) => {}
            ('"' | '\'', None) => quote = Some(c),
            ('(', None) => depth += 1,
            (')', None) if depth == 0 => return Some(i),
            (')', None) => depth -= 1,
            _ => {}
        }
    }
    None
}

/// The classes, attributes and pseudo-classes of a compound selector.
fn class_specificity(compound: &str) -> usize {
    let (mut depth, mut count) = (0, 0);
    for c in compound.chars() {
        match c {
            '.' | ':' if depth == 0 => count += 1,
            '[' => {
                if depth == 0 {
                    count += 1;
                }
                depth += 1;
            }
            '(' => depth += 1,
            ')' | ']' => depth -= 1,
            _ => {}
        }
    }
    count
}
