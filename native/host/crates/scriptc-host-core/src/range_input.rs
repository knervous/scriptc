//! `<input type="range">` for the page: its value members (`min`, `max` and `step` for every input), and what the pointer and the keys do to it. Blitz's `range.rs`
//! keeps the value and blitz-paint draws the slider. The value of `<input type="color">` (Blitz's `color_input.rs`) is read and set here too.
use super::*;

thread_local! {
    /// The slider the main button holds, and its value when the press began (`change` compares against it).
    static HELD: std::cell::RefCell<Option<(NodeId, String)>> = const { std::cell::RefCell::new(None) };
}

fn element(d: &Dom, n: NodeId) -> Option<&blitz_dom::ElementData> {
    d.doc.get_node(n)?.element_data().filter(|e| blitz_dom::range::is_range(e))
}

pub(super) fn get(d: &Dom, n: NodeId, name: &str) -> Option<Value> {
    if matches!(name, "min" | "max" | "step") {
        return (d.tag(n).as_deref() == Some("input")).then(|| Value::Str(d.read_attr(n, name).unwrap_or_default()));
    }
    if name == "value"
        && let Some(e) = d.doc.get_node(n)?.element_data().filter(|e| blitz_dom::color_input::is_color(e))
    {
        return Some(Value::Str(e.color_value()));
    }
    let (number, text) = element(d, n)?.range_value();
    match name {
        "value" => Some(Value::Str(text)),
        "valueAsNumber" => Some(Value::Number(number)),
        _ => None,
    }
}

pub(super) fn set(d: &mut Dom, n: NodeId, name: &str, value: &Value, text: &str) -> bool {
    if matches!(name, "min" | "max" | "step") && d.tag(n).as_deref() == Some("input") {
        d.set_attr(n, name, text);
        return true;
    }
    if name == "value"
        && let Some(e) = d.doc.get_node_mut(n).and_then(|x| x.element_data_mut()).filter(|e| blitz_dom::color_input::is_color(e))
    {
        e.set_color_value(text);
        repaint();
        return true;
    }
    if !matches!(name, "value" | "valueAsNumber") || element(d, n).is_none() {
        return false;
    }
    let Some(e) = d.doc.get_node_mut(n).and_then(|x| x.element_data_mut()) else { return false };
    match value {
        Value::Number(x) if name == "valueAsNumber" => e.set_range_value(x.is_finite().then_some(*x)),
        _ => e.set_range_text(text),
    };
    // A value the page set during a press is the one `change` compares against.
    let now = e.range_value().1;
    HELD.with(|h| {
        if let Some((_, base)) = h.borrow_mut().as_mut().filter(|(m, _)| *m == n) {
            *base = now;
        }
    });
    repaint();
    true
}

pub const METHODS: &[&str] = &["stepUp", "stepDown"];

pub fn is_range(n: NodeId) -> bool {
    with_quiet(|d| element(d, n).is_some())
}

/// `stepUp(count)` and `stepDown(count)`.
pub fn call(n: NodeId, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    if !METHODS.contains(&name) || !is_range(n) {
        return None;
    }
    let count = match args.first() {
        Some(Value::Number(x)) => x.trunc(),
        _ => 1.0,
    };
    let stepped = with(|d| {
        let e = d.doc.get_node_mut(n)?.element_data_mut()?;
        let step = e.range_step()?;
        let to = e.range_value().0 + if name == "stepUp" { count } else { -count } * step;
        Some(e.set_range_value(Some(to)))
    });
    repaint();
    Some(match stepped {
        Some(_) => Ok(Value::Undefined),
        None => Err(dom_error("InvalidStateError", format!("Failed to execute '{name}' on 'HTMLInputElement': This form element does not have an allowed value step."))),
    })
}

/// The user moved it: `input` when the value became another.
fn moved(n: NodeId, to: f64) -> Result<bool, String> {
    let changed = with(|d| d.doc.get_node_mut(n).and_then(|x| x.element_data_mut()).is_some_and(|e| e.set_range_value(Some(to))));
    if changed {
        repaint();
        fire_input_with(n, "input", InputFields::default(), true, false)?;
    }
    Ok(changed)
}

/// The value at viewport CSS px `x`, and whether (x, y) is on the thumb.
fn at(n: NodeId, x: f64, y: f64) -> Option<(f64, bool)> {
    with_quiet(|d| {
        resolve_doc(&mut d.doc, "range");
        let r = d.doc.transformed_client_rect(n)?;
        let e = element(d, n)?;
        let (min, max) = e.range_limits();
        let rtl = blitz_dom::range::right_to_left(d.doc.get_node(n)?);
        let thumb = f64::from(blitz_dom::range::THUMB);
        let room = (r.width - thumb).max(1.0);
        let place = e.range_fraction();
        let center = r.x + thumb / 2.0 + if rtl { 1.0 - place } else { place } * room;
        let along = ((x - r.x - thumb / 2.0) / room).clamp(0.0, 1.0);
        let on_thumb = (x - center).abs() <= thumb / 2.0 && (y - r.y - r.height / 2.0).abs() <= thumb / 2.0;
        Some((min + if rtl { 1.0 - along } else { along } * (max - min), on_thumb))
    })
}

/// A press of the main button that no listener canceled: the thumb goes there, unless it is there already.
pub fn press(target: NodeId, x: f64, y: f64) -> Result<(), String> {
    let Some(before) = with_quiet(|d| element(d, target).filter(|_| !disabled_control(d, target)).map(|e| e.range_value().1)) else { return Ok(()) };
    HELD.with(|h| *h.borrow_mut() = Some((target, before)));
    match at(target, x, y) {
        Some((to, false)) => moved(target, to).map(|_| ()),
        _ => Ok(()),
    }
}

/// The mouse moved with `buttons` held.
pub fn drag(x: f64, y: f64, buttons: u16) -> Result<(), String> {
    let Some(n) = HELD.with(|h| h.borrow().as_ref().map(|(n, _)| *n)) else { return Ok(()) };
    if buttons & 1 == 0 {
        return release();
    }
    match at(n, x, y) {
        Some((to, _)) => moved(n, to).map(|_| ()),
        None => Ok(()),
    }
}

/// The main button went up: `change` when the press changed the value.
pub fn release() -> Result<(), String> {
    let Some((n, before)) = HELD.with(|h| h.borrow_mut().take()) else { return Ok(()) };
    if with_quiet(|d| element(d, n).is_some_and(|e| e.range_value().1 != before)) {
        fire_plain(n, "change", true)?;
    }
    Ok(())
}

/// A key down's default on a focused slider: a step, a page of a tenth, or an end.
pub fn key_default(n: NodeId, key: &str, mods: Mods) -> Result<bool, String> {
    if mods.ctrl || mods.meta || mods.alt {
        return Ok(false);
    }
    let Some(to) = with_quiet(|d| {
        let e = element(d, n).filter(|_| !disabled_control(d, n))?;
        let rtl = blitz_dom::range::right_to_left(d.doc.get_node(n)?);
        let ((min, max), now) = (e.range_limits(), e.range_value().0);
        let step = e.range_step().unwrap_or((max - min) / 100.0);
        let page = ((max - min) / 10.0).max(step);
        Some(match key {
            "ArrowUp" => now + step,
            "ArrowDown" => now - step,
            "ArrowRight" => now + if rtl { -step } else { step },
            "ArrowLeft" => now - if rtl { -step } else { step },
            "PageUp" => now + page,
            "PageDown" => now - page,
            "Home" => min,
            "End" => max,
            _ => return None,
        })
    }) else {
        return Ok(false);
    };
    if moved(n, to)? {
        fire_plain(n, "change", true)?;
    }
    Ok(true)
}
