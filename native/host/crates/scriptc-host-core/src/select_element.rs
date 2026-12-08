//! The `<select>` element for the page: its value and its options' selectedness (Blitz's `select.rs` holds the state and
//! draws a drop-down's line), and what the user does with it. A press on a drop-down, or Space, Enter or a vertical
//! arrow key on a focused one, opens the system's menu over it on macOS; the choice fires `input` and `change`. The
//! program waits while the menu is open. Elsewhere there is no menu yet: the arrow keys, Home and End choose.
//!
//! `SCRIPTC_HOST_INJECT`'s `choose:<index>@<when>` answers the next menu without showing it; in a scripted run a menu
//! nobody answers stays shut.
use super::*;

/// One line of a drop-down's menu.
pub struct Line {
    pub label: String,
    pub enabled: bool,
    /// An optgroup's label; no option.
    pub heading: bool,
    /// The option it chooses, by its place in the select.
    pub index: usize,
}

thread_local! {
    /// What `choose:` left for the next menu.
    static CHOICE: std::cell::Cell<Option<usize>> = const { std::cell::Cell::new(None) };
}

pub fn choose_next(index: usize) {
    CHOICE.with(|c| c.set(Some(index)));
}

fn whole(v: &Value) -> i64 {
    match v {
        Value::Number(x) if x.is_finite() => x.trunc() as i64,
        Value::Bool(b) => i64::from(*b),
        Value::Str(s) => s.trim().parse::<f64>().map_or(0, |x| x.trunc() as i64),
        _ => 0,
    }
}

fn option_value(d: &Dom, option: NodeId) -> String {
    d.read_attr(option, "value").unwrap_or_else(|| d.doc.option_text(option))
}

fn selected_index(d: &Dom, select: NodeId) -> Option<usize> {
    let first = *d.doc.selected_options(select).first()?;
    d.doc.select_options(select).iter().position(|o| *o == first)
}

pub(super) fn get(d: &Dom, n: NodeId, name: &str) -> Option<Value> {
    let place = |i: Option<usize>| Value::Number(i.map_or(-1.0, |i| i as f64));
    Some(match (d.tag(n)?.as_ref(), name) {
        ("select", "value") => Value::Str(d.doc.selected_options(n).first().map(|o| option_value(d, *o)).unwrap_or_default()),
        ("select", "selectedIndex") => place(selected_index(d, n)),
        ("select", "length") => Value::Number(d.doc.select_options(n).len() as f64),
        ("select", "type") => Value::Str(if d.read_attr(n, "multiple").is_some() { "select-multiple" } else { "select-one" }.into()),
        ("option", "value") => Value::Str(option_value(d, n)),
        ("option", "text") => Value::Str(d.doc.option_text(n)),
        ("option", "label") => Value::Str(d.doc.option_label(n)),
        ("option", "selected") => Value::Bool(d.doc.option_selected(n)),
        ("option", "defaultSelected") => Value::Bool(d.read_attr(n, "selected").is_some()),
        ("option", "index") => Value::Number(d.doc.select_of(n).and_then(|s| d.doc.select_options(s).iter().position(|o| *o == n)).unwrap_or(0) as f64),
        ("option", "form") => node_value(d.doc.select_of(n).and_then(|s| text_field::form_of(d, s))),
        _ => return None,
    })
}

/// Whether `name` is one of these properties, set here.
pub(super) fn set(d: &mut Dom, n: NodeId, name: &str, value: &Value, text: &str) -> bool {
    let Some(tag) = d.tag(n) else { return false };
    match (tag.as_ref(), name) {
        ("select", "value") => {
            let found = d.doc.select_options(n).into_iter().find(|o| option_value(d, *o) == text);
            d.doc.pick_option(n, found);
        }
        ("select", "selectedIndex") => {
            let found = usize::try_from(whole(value)).ok().and_then(|i| d.doc.select_options(n).get(i).copied());
            d.doc.pick_option(n, found);
        }
        ("select", "length") => {
            let keep = usize::try_from(whole(value)).unwrap_or(0);
            let options = d.doc.select_options(n);
            for o in options.iter().skip(keep) {
                d.mutate().remove_node(*o);
            }
            for _ in options.len()..keep.min(100_000) {
                let mut m = d.mutate();
                let o = m.create_element(blitz_dom::QualName::new(None, blitz_dom::ns!(html), blitz_dom::LocalName::from("option")), Vec::new());
                m.append_children(n, &[o]);
            }
        }
        ("option", "selected") => d.doc.set_option_selected(n, truthy(value)),
        ("option", "defaultSelected") => {
            if truthy(value) { d.set_attr(n, "selected", "") } else { d.clear_attr(n, "selected") }
        }
        ("option", "text") => d.set_text_content(n, text),
        ("select", "type") | ("option", "index" | "form") => {}
        _ => return false,
    }
    repaint();
    true
}

/// `select.options` and `select.selectedOptions`.
pub fn list(n: NodeId, name: &str) -> Option<Value> {
    if !matches!(name, "options" | "selectedOptions") || tag_of(n).as_deref() != Some("select") {
        return None;
    }
    Some(objects::aux_value(if name == "options" { Aux::Collection(n, "option".into()) } else { Aux::List(with_quiet(|d| d.doc.selected_options(n)).into()) }))
}

pub const METHODS: &[&str] = &["add", "item", "namedItem"];

/// `select.add(option, before)`, `remove(index)`, `item(index)`, `namedItem(name)`. None for `remove()`, the node's own.
pub fn call(n: NodeId, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    if tag_of(n).as_deref() != Some("select") {
        return None;
    }
    let at = |i: i64| usize::try_from(i).ok().and_then(|i| with_quiet(|d| d.doc.select_options(n).get(i).copied()));
    Some(Ok(match name {
        "item" => node_value(at(args.first().map_or(0, whole))),
        "namedItem" => {
            let key = args.first().map(objects::to_display).unwrap_or_default();
            node_value(with_quiet(|d| d.doc.select_options(n).into_iter().find(|o| d.read_attr(*o, "id").as_deref() == Some(&key) || d.read_attr(*o, "name").as_deref() == Some(&key))))
        }
        "remove" if !args.is_empty() => {
            if let Some(o) = at(whole(&args[0])) {
                with(|d| d.mutate().remove_node(o));
            }
            Value::Undefined
        }
        "add" => {
            let Some(Value::Object(r)) = args.first() else { return Some(Err("Failed to execute 'add' on 'HTMLSelectElement': parameter 1 is not of type 'HTMLOptionElement'.".into())) };
            let added = objects::node_id(*r)?;
            let before = match args.get(1) {
                Some(Value::Object(r)) => objects::node_id(*r),
                Some(Value::Null | Value::Undefined) | None => None,
                Some(i) => at(whole(i)),
            };
            with(|d| match before {
                Some(b) => d.mutate().insert_nodes_before(b, &[added]),
                None => d.mutate().append_children(n, &[added]),
            });
            Value::Undefined
        }
        _ => return None,
    }))
}

/// The user chose: the option, then `input` and `change`, when it is another.
fn choose(select: NodeId, index: usize) -> Result<(), String> {
    let changed = with(|d| {
        let Some(option) = d.doc.select_options(select).get(index).copied() else { return false };
        let changed = selected_index(d, select) != Some(index);
        if changed {
            d.doc.pick_option(select, Some(option));
        }
        changed
    });
    if changed {
        repaint();
        fire_input_with(select, "input", InputFields::default(), true, false)?;
        fire_plain(select, "change", true)?;
    }
    Ok(())
}

fn open_menu(select: NodeId) -> Result<(), String> {
    let (lines, selected) = with(|d| {
        let options = d.doc.select_options(select);
        let mut lines = Vec::new();
        let mut group = None;
        for (index, o) in options.iter().enumerate() {
            let parent = d.parent(*o).filter(|p| *p != select);
            if parent != group {
                group = parent;
                if let Some(g) = group {
                    lines.push(Line { label: d.read_attr(g, "label").unwrap_or_default(), enabled: false, heading: true, index: usize::MAX });
                }
            }
            lines.push(Line { label: d.doc.option_label(*o), enabled: !d.doc.option_disabled(*o), heading: false, index });
        }
        (lines, selected_index(d, select))
    });
    let chosen = match CHOICE.with(|c| c.take()) {
        Some(i) => lines.iter().any(|l| l.index == i && l.enabled).then_some(i),
        None if crate::config::scripted() || lines.is_empty() => None,
        None => {
            let at = with_quiet(|d| {
                resolve_doc(&mut d.doc, "select");
                d.doc.transformed_client_rect(select).map_or([0.0; 4], |r| [r.x, r.y, r.width, r.height])
            });
            show_menu(&lines, selected, at)
        }
    };
    match chosen {
        Some(i) => choose(select, i),
        None => Ok(()),
    }
}

#[cfg(all(feature = "window", target_os = "macos"))]
fn show_menu(lines: &[Line], selected: Option<usize>, at: [f64; 4]) -> Option<usize> {
    crate::window::choose_from_menu(lines, selected, at)
}

#[cfg(not(all(feature = "window", target_os = "macos")))]
fn show_menu(_lines: &[Line], _selected: Option<usize>, _at: [f64; 4]) -> Option<usize> {
    None
}

fn drop_down_at(target: NodeId) -> Option<NodeId> {
    with_quiet(|d| (d.doc.is_drop_down(target) && !disabled_control(d, target)).then_some(target))
}

/// A press of the main button that no listener canceled.
pub fn press(target: NodeId) -> Result<(), String> {
    match drop_down_at(target) {
        Some(select) => {
            // The menu takes the release: the page's press ends here.
            if cfg!(target_os = "macos") && !crate::config::scripted() {
                PRESSED.with(|p| p.take());
                with(|d| d.doc.unactive_node());
            }
            open_menu(select)
        }
        None => Ok(()),
    }
}

/// A key down's default on a focused drop-down.
pub fn key_default(n: NodeId, key: &str, mods: Mods) -> Result<bool, String> {
    if mods.ctrl || mods.meta || drop_down_at(n).is_none() {
        return Ok(false);
    }
    if cfg!(target_os = "macos") {
        if matches!(key, " " | "Enter" | "ArrowUp" | "ArrowDown") {
            open_menu(n)?;
            return Ok(true);
        }
        return Ok(false);
    }
    let to = with_quiet(|d| {
        let usable: Vec<usize> = d.doc.select_options(n).iter().enumerate().filter(|(_, o)| !d.doc.option_disabled(**o)).map(|(i, _)| i).collect();
        let now = selected_index(d, n);
        match key {
            "ArrowDown" | "ArrowRight" => usable.iter().copied().find(|i| now.is_none_or(|n| *i > n)),
            "ArrowUp" | "ArrowLeft" => usable.iter().rev().copied().find(|i| now.is_none_or(|n| *i < n)),
            "Home" => usable.first().copied(),
            "End" => usable.last().copied(),
            _ => None,
        }
    });
    match to {
        Some(i) => choose(n, i).map(|()| true),
        None => Ok(false),
    }
}
