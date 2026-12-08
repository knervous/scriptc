//! Boxes and points of the laid-out document as scripts read them: an element's offsets and per-line boxes, a range's text
//! boxes, and what is at a point.
use super::*;
use blitz_dom::BoundingRect;

fn rects_value(rects: &[BoundingRect]) -> Result<Value, String> {
    let values = rects.iter().map(|r| client_rect([r.x, r.y, r.width, r.height])).collect::<Result<Vec<_>, _>>()?;
    Ok(crate::values::new_array(&values))
}

/// `offsetWidth`, `offsetHeight`, `offsetLeft`, `offsetTop` (rounded as browsers do; an inline element's from its line
/// boxes). 0 for an element without a box.
pub fn offset(d: &Dom, n: NodeId, name: &str) -> f64 {
    let Some(r) = boxed(d, n).then(|| d.doc.offset_rect(n)).flatten() else { return 0.0 };
    match name {
        "offsetWidth" => r.width,
        "offsetHeight" => r.height,
        "offsetLeft" => r.x,
        _ => r.y,
    }
    .round()
}

/// `offsetParent`: null for the body, the document element, a fixed element, and one without a box.
pub fn offset_parent(d: &Dom, n: NodeId) -> Option<NodeId> {
    let alone = matches!(d.tag(n).as_deref(), Some("body" | "html")) || d.doc.resolved_style_value(n, "position") == "fixed";
    if alone || !boxed(d, n) {
        return None;
    }
    let mut at = d.up(n);
    while let Some(p) = at.filter(|p| d.is_element(*p)) {
        if d.doc.resolved_style_value(p, "position") != "static" || matches!(d.tag(p).as_deref(), Some("body" | "td" | "th" | "table")) {
            // One outside the element's shadow tree is not shown: the next one that holds the element's host is.
            return Some(d.retarget(p, Some(n)));
        }
        at = d.up(p);
    }
    None
}

/// Whether the element generates a box: in the document, and neither it nor an ancestor is `display: none`.
fn boxed(d: &Dom, n: NodeId) -> bool {
    let mut at = Some(n);
    while let Some(id) = at.filter(|id| d.is_element(*id)) {
        if d.doc.get_node(id).and_then(|n| n.primary_styles()).is_none_or(|s| s.clone_display().is_none()) {
            return false;
        }
        at = d.up(id);
    }
    d.connected(n) && !d.in_light_children(n)
}

fn element_rects(d: &Dom, n: NodeId) -> Vec<BoundingRect> {
    if !boxed(d, n) {
        return Vec::new();
    }
    d.doc.node_client_rects(n).into_iter().map(|r| d.doc.with_transforms(n, r)).collect()
}

/// An element's `getClientRects()`: its border box, or one box per line for an inline element.
pub fn client_rects(n: NodeId) -> Result<Value, String> {
    let rects = with_quiet(|d| {
        resolve_doc(&mut d.doc, "getClientRects");
        element_rects(d, n)
    });
    rects_value(&rects)
}

/// A range's boxes, as browsers give them: the boxes of each element wholly inside it, and of the text outside those, one
/// per text node and line. `texts` are the text nodes with the units of each inside the range.
pub fn range_rects(elements: &[NodeId], texts: &[(NodeId, usize, usize)], whole: bool) -> Result<Value, String> {
    let rects = with_quiet(|d| {
        resolve_doc(&mut d.doc, "Range.getClientRects");
        let mut rects: Vec<BoundingRect> = elements.iter().flat_map(|n| element_rects(d, *n)).collect();
        for &(n, start, end) in texts {
            let Some(parent) = d.parent(n).filter(|p| boxed(d, *p)) else { continue };
            // Text the layout does not map to its node (collapsed white space): its element's boxes.
            rects.extend(d.doc.text_client_rects(n, start, end).unwrap_or_else(|| element_rects(d, parent)));
        }
        rects
    });
    if !whole {
        return rects_value(&rects);
    }
    let sized: Vec<BoundingRect> = rects.iter().filter(|r| r.width > 0.0 && r.height > 0.0).cloned().collect();
    let all = if sized.is_empty() { rects.into_iter().take(1).collect() } else { sized };
    let r = all.into_iter().reduce(BoundingRect::union);
    client_rect(r.map_or([0.0; 4], |r| [r.x, r.y, r.width, r.height]))
}

fn inside(d: &Dom, x: f64, y: f64) -> bool {
    let (v, scale) = (d.doc.viewport(), d.doc.viewport().scale_f64());
    x >= 0.0 && y >= 0.0 && x < f64::from(v.window_size.0) / scale && y < f64::from(v.window_size.1) / scale
}

/// `document.elementFromPoint` (the first only) and `elementsFromPoint`: the element drawn there and the ones holding it.
/// An element that another, unrelated one covers is not listed.
pub fn elements_at(x: f64, y: f64) -> Vec<NodeId> {
    with_quiet(|d| {
        if !inside(d, x, y) {
            return Vec::new();
        }
        let mut out = Vec::new();
        let mut at = Some(hit_target(d, x, y));
        while let Some(n) = at.filter(|n| d.is_element(*n)) {
            // One that holds it without covering the point (around a fixed element) is not there.
            let covers = |r: BoundingRect| x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
            if !d.is_shadow_root(n) && (out.is_empty() || d.document_element() == Some(n) || element_rects(d, n).into_iter().any(covers)) {
                out.push(n);
            }
            at = d.up(n);
        }
        out
    })
}

/// `document.caretRangeFromPoint`: the text position nearest the point in the box drawn there.
pub fn caret_at(x: f64, y: f64) -> Option<(NodeId, usize)> {
    with_quiet(|d| {
        resolve_doc(&mut d.doc, "caretRangeFromPoint");
        if !inside(d, x, y) {
            return None;
        }
        let hit = d.doc.find_text_position(x as f32, y as f32).and_then(|(root, byte)| d.doc.inline_boundary_at(root, byte));
        Some(hit.map_or_else(|| (hit_target(d, x, y), 0), |c| (c.node, c.offset)))
    })
}

/// An element's attributes as `attributes` and `getAttributeNode` show them (a copy: later changes do not show in it).
pub fn attributes(n: NodeId) -> Result<Vec<Value>, String> {
    let attributes: Vec<(blitz_dom::QualName, String)> = with_quiet(|d| {
        d.doc.sync_style_text(n);
        d.attributes(n).iter().map(|a| (a.name.clone(), a.value.clone())).collect()
    });
    attributes
        .into_iter()
        .map(|(q, value)| {
            let (name, local) = (qualified(&q), q.local.to_string());
            let attr = crate::values::new_object();
            let Value::Object(r) = attr else { unreachable!() };
            for (k, v) in [("name", &name), ("localName", &local), ("nodeName", &name), ("value", &value), ("nodeValue", &value)] {
                crate::values::set(r, k, Value::Str(v.clone()))?;
            }
            crate::values::set(r, "nodeType", Value::Number(2.0))?;
            crate::values::set(r, "specified", Value::Bool(true))?;
            crate::values::set(r, "namespaceURI", if q.ns.is_empty() { Value::Null } else { Value::Str(q.ns.to_string()) })?;
            crate::values::set(r, "prefix", q.prefix.as_ref().map_or(Value::Null, |p| Value::Str(p.to_string())))?;
            Ok(attr)
        })
        .collect()
}

/// An attribute's name as markup writes it, `xlink:href`.
pub fn qualified(q: &blitz_dom::QualName) -> String {
    q.prefix.as_ref().map_or_else(|| q.local.to_string(), |p| format!("{p}:{}", q.local))
}

/// The attribute an ARIA member reflects (`ariaLabel` is `aria-label`, `role` itself); None for another name.
pub fn aria_attribute(name: &str) -> Option<String> {
    if name == "role" {
        return Some(name.into());
    }
    let rest = name.strip_prefix("aria").filter(|r| r.starts_with(|c: char| c.is_ascii_uppercase()))?;
    (!rest.ends_with("Element") && !rest.ends_with("Elements")).then(|| format!("aria-{}", rest.to_ascii_lowercase()))
}

/// `innerText`: the text as drawn, with a line break per `<br>` and between blocks, white space collapsed where the style
/// collapses it, and nothing from `display: none`; an element without a box gives its textContent.
pub fn inner_text(n: NodeId) -> String {
    with_quiet(|d| {
        resolve_doc(&mut d.doc, "innerText");
        if !boxed(d, n) {
            return d.doc.get_node(n).map(|node| node.text_content()).unwrap_or_default();
        }
        let mut out = Drawn { text: String::new(), breaks: 0, space: false };
        for c in d.children(n) {
            drawn_text(d, c, &mut out);
        }
        out.text
    })
}

struct Drawn {
    text: String,
    /// Line breaks owed before the next text (the most any block asked for).
    breaks: usize,
    /// A collapsible space owed before the next text on this line.
    space: bool,
}

impl Drawn {
    fn push(&mut self, s: &str) {
        if self.breaks > 0 {
            if !self.text.is_empty() {
                self.text.extend(std::iter::repeat_n('\n', self.breaks));
            }
            (self.breaks, self.space) = (0, false);
        }
        if std::mem::take(&mut self.space) && !self.text.is_empty() && !self.text.ends_with('\n') {
            self.text.push(' ');
        }
        self.text.push_str(s);
    }
}

fn drawn_text(d: &Dom, n: NodeId, out: &mut Drawn) {
    let Some(node) = d.doc.get_node(n) else { return };
    if let NodeData::Text(t) = &node.data {
        let style = d.parent(n).map(|p| d.doc.resolved_style_value(p, "white-space")).unwrap_or_default();
        if style.starts_with("pre") || style == "break-spaces" {
            if !t.content.is_empty() {
                out.push(&t.content);
            }
            return;
        }
        let white = |c: char| matches!(c, ' ' | '\t' | '\n' | '\r');
        for (i, word) in t.content.split(white).enumerate() {
            out.space |= i > 0;
            if !word.is_empty() {
                out.push(word);
            }
        }
        return;
    }
    if !d.is_element(n) {
        return;
    }
    let display = d.doc.resolved_style_value(n, "display");
    if display == "none" || matches!(d.tag(n).as_deref(), Some("script" | "style" | "textarea" | "select")) {
        return;
    }
    if d.tag(n).as_deref() == Some("br") {
        out.space = false;
        out.push("\n");
        return;
    }
    let lines = match d.tag(n).as_deref() {
        Some("p") => 2,
        _ if display.starts_with("inline") || display == "contents" || display.starts_with("table-cell") => 0,
        _ => 1,
    };
    out.breaks = out.breaks.max(lines);
    for c in d.children(n) {
        drawn_text(d, c, out);
    }
    out.breaks = out.breaks.max(lines);
}

/// `el.innerText = text`: its text in place of its children, a `<br>` for each line break.
pub fn set_inner_text(d: &mut Dom, n: NodeId, text: &str) {
    d.set_text_content(n, "");
    for (i, line) in text.replace("\r\n", "\n").split(['\n', '\r']).enumerate() {
        let mut new = Vec::new();
        if i > 0 {
            new.push(d.mutate().create_element(html_name("br"), vec![]));
        }
        if !line.is_empty() {
            new.push(d.mutate().create_text_node(line));
        }
        d.mutate().append_children(n, &new);
        d.queue_added(n, &new);
    }
}
