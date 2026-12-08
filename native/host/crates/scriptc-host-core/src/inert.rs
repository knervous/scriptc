//! Markup and trees outside the page's document: documents made by `DOMParser` and `document.implementation`, a
//! template's `content`, `importNode` / `adoptNode`, and the tree traversals (`createNodeIterator`, `createTreeWalker`).
//!
//! A made document is a detached element standing for one, with `<html><head><body>` under it, as a DocumentFragment is
//! (selection.rs). Nothing in it loads or runs.
use super::*;
use std::collections::HashSet;

thread_local! {
    static DOCUMENTS: RefCell<HashSet<NodeId>> = RefCell::new(HashSet::new());
    static WALKS: RefCell<Vec<Walk>> = const { RefCell::new(Vec::new()) };
}

pub fn is_document(n: NodeId) -> bool {
    DOCUMENTS.with(|d| d.borrow().contains(&n))
}

/// The made document a node is in, if any.
pub(super) fn document_of(d: &Dom, n: NodeId) -> Option<NodeId> {
    if DOCUMENTS.with(|all| all.borrow().is_empty()) {
        return None;
    }
    let mut at = Some(n);
    while let Some(id) = at {
        if is_document(id) {
            return Some(id);
        }
        at = d.parent(id);
    }
    None
}

/// `DOMParser`'s document of an HTML text.
pub fn parse_document(html: &str) -> NodeId {
    let doc = with(|d| {
        let mut m = d.mutate();
        let doc = m.create_element(html_name("div"), vec![]);
        blitz_html::DocumentHtmlParser::parse_document_under(&mut m, doc, html);
        doc
    });
    DOCUMENTS.with(|d| d.borrow_mut().insert(doc));
    doc
}

/// A new document with an empty body: `title` is its title element's text (None: no title element).
pub fn new_document(title: Option<&str>) -> NodeId {
    let doc = with(|d| {
        let make = |d: &mut Dom, tag: &str, parent: Option<NodeId>| {
            let n = d.mutate().create_element(html_name(tag), vec![]);
            if let Some(p) = parent {
                d.mutate().append_children(p, &[n]);
            }
            n
        };
        let doc = make(d, "div", None);
        let html = make(d, "html", Some(doc));
        let head = make(d, "head", Some(html));
        if let Some(t) = title {
            let el = make(d, "title", Some(head));
            d.set_text_content(el, t);
        }
        make(d, "body", Some(html));
        doc
    });
    DOCUMENTS.with(|d| d.borrow_mut().insert(doc));
    doc
}

/// A made document's members (None: an element's, which stand in for the rest).
pub fn document_get(n: NodeId, name: &str) -> Option<Value> {
    let child = |tag: &str| {
        with(|d| {
            let html = d.element_children(n).first().copied()?;
            if tag == "html" { Some(html) } else { d.element_children(html).into_iter().find(|c| d.tag(*c).as_deref() == Some(tag)) }
        })
    };
    Some(match name {
        "nodeType" => Value::Number(9.0),
        "nodeName" => Value::Str("#document".into()),
        "documentElement" => node_value(child("html")),
        "head" => node_value(child("head")),
        "body" => node_value(child("body")),
        "title" => Value::Str(child("head").map_or(String::new(), |h| with(|d| d.element_children(h).into_iter().find(|c| d.tag(*c).as_deref() == Some("title")).and_then(|t| d.doc.get_node(t)).map(|t| t.text_content()).unwrap_or_default()))),
        "ownerDocument" | "defaultView" | "parentNode" | "textContent" | "nodeValue" => Value::Null,
        "implementation" => objects::page_object(crate::page::PageObj::DomImplementation),
        "readyState" => Value::Str("complete".into()),
        "tagName" | "localName" | "id" | "className" | "innerHTML" | "outerHTML" | "style" => Value::Undefined,
        _ => return None,
    })
}

/// A template element's `content`: the fragment its markup is parsed into.
pub fn template_content(n: NodeId) -> NodeId {
    with(|d| {
        let content = d.mutate().template_contents(n);
        selection::mark_fragment(content);
        content
    })
}

/// A template's markup: parsed as the template's own (a `<td>` stays), then moved into its content.
pub fn set_template_html(n: NodeId, html: &str) {
    let content = template_content(n);
    with(|d| {
        d.remove_children(content);
        d.set_inner_html(n, html);
        for c in d.children(n) {
            d.mutate().append_children(content, &[c]);
        }
    });
}

// ---- traversals ----------------------------------------------------------------------------------------------------

/// A NodeIterator or a TreeWalker. It keeps its nodes by id and its filter by a count held for the page's life.
struct Walk {
    root: NodeId,
    iterator: bool,
    /// The reference node (`referenceNode`, `currentNode`).
    at: NodeId,
    /// A NodeIterator's pointer is before its reference.
    before: bool,
    /// The node before the reference in tree order when it was reached, then its ancestors: where the iteration goes on
    /// when the reference was taken out of the tree.
    back: Vec<NodeId>,
    show: u32,
    filter: Option<Value>,
}

pub fn new_walk(iterator: bool, args: &[Value]) -> Result<Value, String> {
    let what = if iterator { "createNodeIterator" } else { "createTreeWalker" };
    let root = match args.first() {
        Some(Value::Object(r)) => objects::node_id(*r),
        _ => None,
    }
    .ok_or_else(|| format!("Failed to execute '{what}' on 'Document': parameter 1 is not of type 'Node'."))?;
    let show = match args.get(1) {
        Some(Value::Number(x)) => *x as i64 as u32,
        _ => u32::MAX,
    };
    let filter = args.get(2).filter(|v| !matches!(v, Value::Null | Value::Undefined)).cloned();
    if let Some(f) = &filter {
        crate::values::retain_value(f);
    }
    let i = WALKS.with(|w| {
        let mut w = w.borrow_mut();
        w.push(Walk { root, iterator, at: root, before: true, back: Vec::new(), show, filter });
        w.len() - 1
    });
    Ok(objects::aux_value(Aux::Walk(i)))
}

pub fn walk_methods(i: usize) -> &'static [&'static str] {
    if WALKS.with(|w| w.borrow()[i].iterator) {
        &["nextNode", "previousNode", "detach"]
    } else {
        &["nextNode", "previousNode", "parentNode", "firstChild", "lastChild", "nextSibling", "previousSibling"]
    }
}

pub fn walk_interface(i: usize) -> &'static str {
    if WALKS.with(|w| w.borrow()[i].iterator) { "NodeIterator" } else { "TreeWalker" }
}

pub fn walk_get(i: usize, name: &str) -> Option<Value> {
    WALKS.with(|w| {
        let w = w.borrow();
        let k = &w[i];
        Some(match name {
            "root" => node_value(Some(k.root)),
            "currentNode" if !k.iterator => node_value(Some(k.at)),
            "referenceNode" if k.iterator => node_value(Some(k.at)),
            "pointerBeforeReferenceNode" if k.iterator => Value::Bool(k.before),
            "whatToShow" => Value::Number(f64::from(k.show)),
            "filter" => k.filter.clone().unwrap_or(Value::Null),
            _ => return None,
        })
    })
}

pub fn walk_set(i: usize, name: &str, value: &Value) {
    if let (Some(n), "currentNode") = (if let Value::Object(r) = value { objects::node_id(*r) } else { None }, name) {
        WALKS.with(|w| w.borrow_mut()[i].at = n);
    }
}

#[derive(PartialEq)]
enum Verdict {
    Accept,
    Skip,
    Reject,
}

fn judge(i: usize, n: NodeId) -> Result<Verdict, String> {
    let (show, filter) = WALKS.with(|w| (w.borrow()[i].show, w.borrow()[i].filter.clone()));
    let Value::Number(kind) = get(n, "nodeType")?.unwrap_or(Value::Number(1.0)) else { return Ok(Verdict::Skip) };
    if show & (1u32 << (kind as u32 - 1)) == 0 {
        return Ok(Verdict::Skip);
    }
    let Some(filter) = filter else { return Ok(Verdict::Accept) };
    let node = node_value(Some(n));
    let answer = match &filter {
        Value::Object(r) if !objects::is_callable(*r) => {
            let accept = objects::get(*r, "acceptNode")?;
            crate::values::call_value(&accept, Some(*r), &[node])?
        }
        f => crate::values::call_value(f, None, &[node])?,
    };
    Ok(match answer {
        Value::Number(x) if x == 1.0 => Verdict::Accept,
        Value::Bool(true) => Verdict::Accept,
        Value::Number(x) if x == 2.0 => Verdict::Reject,
        _ => Verdict::Skip,
    })
}

/// The next node in tree order under `root` (`into`: its children count).
fn following(d: &Dom, root: NodeId, n: NodeId, into: bool) -> Option<NodeId> {
    if into && let Some(c) = d.children(n).first() {
        return Some(*c);
    }
    let mut at = n;
    while at != root {
        if let Some(s) = d.sibling(at, 1, false) {
            return Some(s);
        }
        at = d.parent(at)?;
    }
    None
}

fn preceding(d: &Dom, root: NodeId, n: NodeId) -> Option<NodeId> {
    if n == root {
        return None;
    }
    match d.sibling(n, -1, false) {
        Some(mut s) => {
            while let Some(c) = d.children(s).last() {
                s = *c;
            }
            Some(s)
        }
        None => d.parent(n),
    }
}

fn under(d: &Dom, root: NodeId, n: NodeId) -> bool {
    let mut at = Some(n);
    while let Some(id) = at {
        if id == root {
            return true;
        }
        at = d.parent(id);
    }
    false
}

pub fn walk_call(i: usize, name: &str) -> Result<Value, String> {
    let (root, iterator, at, before, back) = WALKS.with(|w| {
        let w = w.borrow();
        (w[i].root, w[i].iterator, w[i].at, w[i].before, w[i].back.clone())
    });
    let found = match name {
        "detach" => return Ok(Value::Undefined),
        "nextNode" | "previousNode" if iterator => {
            let next = name == "nextNode";
            // A reference taken out of the tree: the iteration stands after the nearest node before it still there.
            let (mut n, mut before) = with(|d| if under(d, root, at) { (at, before) } else { (back.iter().copied().find(|b| under(d, root, *b)).unwrap_or(root), false) });
            loop {
                if next == before {
                    before = !next;
                } else {
                    match with(|d| if next { following(d, root, n, true) } else { preceding(d, root, n) }) {
                        Some(m) => n = m,
                        None => return Ok(Value::Null),
                    }
                }
                if judge(i, n)? == Verdict::Accept {
                    break;
                }
            }
            let back = with(|d| {
                let mut back: Vec<NodeId> = preceding(d, root, n).into_iter().collect();
                let mut up = d.parent(n);
                while let Some(p) = up.filter(|_| n != root) {
                    back.push(p);
                    up = if p == root { None } else { d.parent(p) };
                }
                back
            });
            WALKS.with(|w| {
                let w = &mut w.borrow_mut()[i];
                (w.at, w.before, w.back) = (n, before, back);
            });
            return Ok(node_value(Some(n)));
        }
        "nextNode" => {
            let (mut n, mut into) = (at, true);
            loop {
                match with(|d| following(d, root, n, into)) {
                    Some(m) => n = m,
                    None => break None,
                }
                match judge(i, n)? {
                    Verdict::Accept => break Some(n),
                    v => into = v != Verdict::Reject,
                }
            }
        }
        "previousNode" => {
            let mut n = at;
            loop {
                match with(|d| preceding(d, root, n)) {
                    Some(m) => n = m,
                    None => break None,
                }
                // A rejected ancestor hides what is under it.
                let mut hidden = false;
                let mut up = with(|d| d.parent(n));
                while let Some(p) = up.filter(|p| *p != root && n != root) {
                    hidden |= judge(i, p)? == Verdict::Reject;
                    up = with(|d| d.parent(p));
                }
                if !hidden && judge(i, n)? == Verdict::Accept {
                    break Some(n);
                }
            }
        }
        "parentNode" => {
            let mut n = at;
            loop {
                match with(|d| d.parent(n)).filter(|_| n != root) {
                    Some(p) => n = p,
                    None => break None,
                }
                if judge(i, n)? == Verdict::Accept {
                    break Some(n);
                }
            }
        }
        // The nearest accepted node below (or beside), looking inside skipped ones.
        "firstChild" | "lastChild" | "nextSibling" | "previousSibling" => {
            let forward = matches!(name, "firstChild" | "nextSibling");
            let mut list: Vec<NodeId> = if name.ends_with("Child") {
                with(|d| d.children(at))
            } else if at == root {
                Vec::new()
            } else {
                with(|d| {
                    let mut out = Vec::new();
                    let mut s = d.sibling(at, if forward { 1 } else { -1 }, false);
                    while let Some(n) = s {
                        out.push(n);
                        s = d.sibling(n, if forward { 1 } else { -1 }, false);
                    }
                    if !forward {
                        out.reverse();
                    }
                    out
                })
            };
            let mut found = None;
            if forward {
                list.reverse();
            }
            while let Some(n) = list.pop() {
                match judge(i, n)? {
                    Verdict::Accept => {
                        found = Some(n);
                        break;
                    }
                    Verdict::Skip => {
                        let mut inner = with(|d| d.children(n));
                        if forward {
                            inner.reverse();
                        }
                        list.extend(inner);
                    }
                    Verdict::Reject => {}
                }
            }
            found
        }
        _ => return Err(format!("{name} is not a function")),
    };
    if let Some(n) = found {
        WALKS.with(|w| w.borrow_mut()[i].at = n);
    }
    Ok(node_value(found))
}

/// NodeFilter's constants.
pub fn filter_constant(name: &str) -> Option<f64> {
    Some(match name {
        "FILTER_ACCEPT" => 1.0,
        "FILTER_REJECT" => 2.0,
        "FILTER_SKIP" => 3.0,
        "SHOW_ALL" => f64::from(u32::MAX),
        "SHOW_ELEMENT" => 1.0,
        "SHOW_ATTRIBUTE" => 2.0,
        "SHOW_TEXT" => 4.0,
        "SHOW_CDATA_SECTION" => 8.0,
        "SHOW_PROCESSING_INSTRUCTION" => 64.0,
        "SHOW_COMMENT" => 128.0,
        "SHOW_DOCUMENT" => 256.0,
        "SHOW_DOCUMENT_TYPE" => 512.0,
        "SHOW_DOCUMENT_FRAGMENT" => 1024.0,
        _ => return None,
    })
}
