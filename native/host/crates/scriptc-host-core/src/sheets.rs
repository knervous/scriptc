//! A `<style>` element's CSSStyleSheet (a child module of dom.rs, over its document): `style.sheet`, its live
//! `cssRules` (and `rules`), `insertRule` and `deleteRule`, and each rule's `selectorText` and `cssText`.
//!
//! The rules are the element's text, split at the top level. A change to them is written back as the element's text
//! before the next style or layout read, or the next frame, so a run of `insertRule` calls parses the sheet once. (A
//! browser leaves the element's text alone; here `textContent` shows the rules once they are written back.) Setting the
//! element's text replaces the rules.

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

use super::{Aux, BaseDocument, NodeId, dom_error, repaint, str_of, with};
use crate::objects::{self, Value};

struct Sheet {
    /// The element's text the rules came from, or were last written to.
    text: String,
    rules: Vec<Rc<str>>,
    /// The rules changed since.
    changed: bool,
}

thread_local! {
    static SHEETS: RefCell<HashMap<NodeId, Sheet>> = RefCell::new(HashMap::new());
}

/// A stylesheet's top-level rules: each `selector { ... }` or `@rule ...;`, comments left out.
fn split(css: &str) -> Vec<Rc<str>> {
    let b = css.as_bytes();
    let (mut out, mut rule, mut depth, mut i, mut from) = (Vec::new(), String::new(), 0usize, 0, 0);
    while i < b.len() {
        match b[i] {
            b'/' if b.get(i + 1) == Some(&b'*') => {
                rule.push_str(&css[from..i]);
                i = css[i + 2..].find("*/").map_or(b.len(), |e| i + 2 + e + 2);
                from = i;
                continue;
            }
            b'\\' => i += 1,
            q @ (b'"' | b'\'') => {
                i += 1;
                while i < b.len() && b[i] != q {
                    i += if b[i] == b'\\' { 2 } else { 1 };
                }
            }
            b'{' => depth += 1,
            c @ (b'}' | b';') if depth <= 1 && (c == b'}' || depth == 0) => {
                depth = 0;
                rule.push_str(&css[from..=i]);
                from = i + 1;
                if rule.trim().len() > 1 {
                    out.push(Rc::from(rule.trim()));
                }
                rule.clear();
            }
            b'}' => depth -= 1,
            _ => {}
        }
        i += 1;
    }
    // Text that ends inside a rule: CSS closes what is open.
    rule.push_str(css.get(from..).unwrap_or(""));
    if depth > 0 {
        rule.push_str(&"}".repeat(depth));
        out.push(Rc::from(rule.trim()));
    }
    out
}

fn text_of(doc: &BaseDocument, n: NodeId) -> String {
    doc.get_node(n).map(|n| n.text_content()).unwrap_or_default()
}

/// The sheet's rules, read again when the element's text is not what they came from.
fn rules<R>(n: NodeId, f: impl FnOnce(&mut Sheet) -> R) -> R {
    let text = with(|d| text_of(&d.doc, n));
    SHEETS.with(|s| {
        let mut sheets = s.borrow_mut();
        let sheet = sheets.entry(n).or_insert_with(|| Sheet { rules: split(&text), text: text.clone(), changed: false });
        if sheet.text != text {
            *sheet = Sheet { rules: split(&text), text, changed: false };
        }
        f(sheet)
    })
}

/// Writes the changed sheets into the document (before a style or layout read, and before a frame).
pub fn flush(doc: &mut BaseDocument) {
    SHEETS.with(|s| {
        for (&n, sheet) in s.borrow_mut().iter_mut().filter(|(_, sheet)| sheet.changed) {
            sheet.changed = false;
            // The element's text was set after the rules changed: the text wins.
            if doc.get_node(n).is_none() || text_of(doc, n) != sheet.text {
                continue;
            }
            sheet.text = sheet.rules.join("\n");
            let children = doc.get_node(n).map(|n| n.children.to_vec()).unwrap_or_default();
            let mut m = doc.mutate();
            for c in children {
                m.remove_node(c);
            }
            let t = m.create_text_node(&sheet.text);
            m.append_children(n, &[t]);
        }
    });
}

pub fn get(a: &Aux, name: &str) -> Option<Value> {
    match a {
        Aux::Sheet(n) => match name {
            "cssRules" | "rules" => Some(objects::aux_value(Aux::Rules(*n))),
            "ownerNode" => Some(Value::Object(objects::node_ref(*n))),
            "disabled" => Some(Value::Bool(false)),
            "type" => Some(Value::Str("text/css".into())),
            _ => None,
        },
        Aux::Rules(n) if name == "length" => Some(Value::Number(rules(*n, |s| s.rules.len()) as f64)),
        Aux::Rules(n) => name.parse::<usize>().ok().map(|i| rule(*n, i).unwrap_or(Value::Undefined)),
        Aux::Rule(css) => match name {
            "cssText" => Some(Value::Str(css.to_string())),
            "selectorText" if !css.starts_with('@') => Some(Value::Str(css.split('{').next().unwrap_or("").trim().into())),
            "type" => Some(Value::Number(if css.starts_with('@') { 0.0 } else { 1.0 })),
            _ => None,
        },
        _ => None,
    }
}

fn rule(n: NodeId, i: usize) -> Option<Value> {
    rules(n, |s| s.rules.get(i).cloned()).map(|r| objects::aux_value(Aux::Rule(r)))
}

pub fn has_method(a: &Aux, name: &str) -> bool {
    match a {
        Aux::Sheet(_) => matches!(name, "insertRule" | "deleteRule" | "toString"),
        Aux::Rules(_) => matches!(name, "item" | "toString"),
        _ => name == "toString",
    }
}

pub fn call(a: &Aux, name: &str, args: &[Value]) -> Result<Value, String> {
    let index = |i: usize| match args.get(i) {
        Some(Value::Number(x)) if *x >= 0.0 => *x as usize,
        _ => 0,
    };
    let range = || dom_error("IndexSizeError", "the index is not in the sheet's rules");
    match (a, name) {
        (Aux::Rules(n), "item") => Ok(rule(*n, index(0)).unwrap_or(Value::Null)),
        (Aux::Sheet(n), "insertRule") => {
            let mut parsed = split(&str_of(args.first()));
            if parsed.len() != 1 {
                return Err(dom_error("SyntaxError", "Failed to parse the rule"));
            }
            let at = index(1);
            rules(*n, |s| {
                if at > s.rules.len() {
                    return Err(range());
                }
                s.rules.insert(at, parsed.remove(0));
                s.changed = true;
                Ok(())
            })?;
            repaint();
            Ok(Value::Number(at as f64))
        }
        (Aux::Sheet(n), "deleteRule") => {
            let at = index(0);
            rules(*n, |s| {
                if at >= s.rules.len() {
                    return Err(range());
                }
                s.rules.remove(at);
                s.changed = true;
                Ok(())
            })?;
            repaint();
            Ok(Value::Undefined)
        }
        _ => Err(format!("{name} is not a function")),
    }
}

pub fn interface(a: &Aux) -> &'static str {
    match a {
        Aux::Sheet(_) => "CSSStyleSheet",
        Aux::Rules(_) => "CSSRuleList",
        _ => "CSSStyleRule",
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn splits_top_level_rules() {
        let of = |s: &str| super::split(s).iter().map(|r| r.to_string()).collect::<Vec<_>>();
        assert_eq!(of("a { b: c } /* x { */ @import 'd;';\n@media x { e { f: \"}\" } }"), ["a { b: c }", "@import 'd;';", "@media x { e { f: \"}\" } }"]);
        assert_eq!(of("a { b: c"), ["a { b: c}"]);
        assert!(of("  ").is_empty());
    }
}
