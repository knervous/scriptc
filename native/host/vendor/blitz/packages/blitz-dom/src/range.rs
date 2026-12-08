//! [fork] `<input type="range">`: its value as HTML keeps it (within `min` and `max`, on a step, halfway until something
//! sets it) and its place on the track. blitz-paint draws it (`draw_range`); upstream laid out nothing for it.

use crate::node::{ElementData, Node, SpecialElementData};
use markup5ever::{LocalName, local_name};

/// Chromium's slider (CSS px): as wide as this unless its style says otherwise, as high as its thumb.
pub const WIDTH: f32 = 129.0;
pub const THUMB: f32 = 16.0;

#[derive(Clone)]
pub struct RangeData {
    value: f64,
    text: String,
    /// Script or the user set the value: the `value` attribute no longer does.
    dirty: bool,
}

/// HTML's floating-point number: no spaces, plus sign, "inf" or "nan".
fn number(text: &str) -> Option<f64> {
    let plain = !text.starts_with('+') && text.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'-' | b'+' | b'.' | b'e' | b'E'));
    text.parse::<f64>().ok().filter(|x| plain && !text.ends_with('.') && x.is_finite())
}

/// The digits after the point of the shortest decimal that is `x`.
fn decimals(x: f64) -> usize {
    let text = format!("{x}");
    text.split_once('.').map_or(0, |(_, after)| after.len())
}

fn trimmed(x: f64, digits: usize) -> (f64, String) {
    let mut text = format!("{x:.digits$}");
    if text.contains('.') {
        text.truncate(text.trim_end_matches('0').trim_end_matches('.').len());
    }
    if text == "-0" {
        text = "0".into();
    }
    (text.parse().unwrap_or(x), text)
}

fn attr(element: &ElementData, name: &str) -> Option<f64> {
    number(element.attr(LocalName::from(name))?)
}

pub fn is_range(element: &ElementData) -> bool {
    element.name.local == local_name!("input") && element.attr(local_name!("type")).is_some_and(|t| t.eq_ignore_ascii_case("range"))
}

/// Whether the node's slider runs from right to left.
pub fn right_to_left(node: &Node) -> bool {
    node.primary_styles().is_some_and(|s| s.clone_direction() == style::computed_values::direction::T::Rtl)
}

impl ElementData {
    /// (min, max); a `max` below `min` leaves one value, `min`.
    pub fn range_limits(&self) -> (f64, f64) {
        let min = attr(self, "min").unwrap_or(0.0);
        (min, attr(self, "max").unwrap_or(100.0).max(min))
    }

    /// None for `step="any"`.
    pub fn range_step(&self) -> Option<f64> {
        if self.attr(local_name!("step")).is_some_and(|s| s.eq_ignore_ascii_case("any")) {
            return None;
        }
        Some(attr(self, "step").filter(|s| *s > 0.0).unwrap_or(1.0))
    }

    /// The nearest value the control can hold: halfway for none.
    fn nearest_in_range(&self, value: Option<f64>) -> (f64, String) {
        let (min, max) = self.range_limits();
        let value = value.unwrap_or(min + (max - min) / 2.0).clamp(min, max);
        let Some(step) = self.range_step() else { return (value, trimmed(value, decimals(value)).1) };
        let base = attr(self, "min").or_else(|| attr(self, "value")).unwrap_or(0.0);
        let digits = decimals(step).max(decimals(base));
        let mut steps = ((value - base) / step + 0.5 + 1e-9).floor();
        if base + steps * step > max + step * 1e-9 {
            steps -= 1.0;
        }
        if base + steps * step < min - step * 1e-9 {
            steps += 1.0;
        }
        let on_step = base + steps * step;
        if on_step > max + step * 1e-9 { (value, trimmed(value, decimals(value)).1) } else { trimmed(on_step, digits) }
    }

    fn clean_range(&self) -> RangeData {
        let held = self.text_input_data().map(|t| t.value()).filter(|t| !t.is_empty());
        let given = held.as_deref().or_else(|| self.attr(local_name!("value"))).and_then(number);
        let (value, text) = self.nearest_in_range(given);
        RangeData { value, text, dirty: false }
    }

    /// The control's value as (number, text).
    pub fn range_value(&self) -> (f64, String) {
        match &self.special_data {
            SpecialElementData::Range(data) => (data.value, data.text.clone()),
            _ => {
                let data = self.clean_range();
                (data.value, data.text)
            }
        }
    }

    /// Sets the value (None, no number, is the one halfway); whether it became another.
    pub fn set_range_value(&mut self, value: Option<f64>) -> bool {
        let before = self.range_value().1;
        let (value, text) = self.nearest_in_range(value);
        let changed = text != before;
        self.special_data = SpecialElementData::Range(Box::new(RangeData { value, text, dirty: true }));
        changed
    }

    /// Sets the value from text, as script does.
    pub fn set_range_text(&mut self, text: &str) -> bool {
        self.set_range_value(number(text))
    }

    /// How far along the track the value is, 0 to 1.
    pub fn range_fraction(&self) -> f64 {
        let (min, max) = self.range_limits();
        if max > min { ((self.range_value().0 - min) / (max - min)).clamp(0.0, 1.0) } else { 0.0 }
    }
}

/// An attribute of the element changed: a range input's value follows it.
pub(crate) fn attribute_changed(element: &mut ElementData, name: &LocalName) {
    if !matches!(&**name, "type" | "min" | "max" | "step" | "value") {
        return;
    }
    if !is_range(element) {
        if matches!(element.special_data, SpecialElementData::Range(_)) {
            element.special_data = SpecialElementData::None;
        }
        return;
    }
    let data = match &element.special_data {
        SpecialElementData::Range(held) if held.dirty || &**name != "value" => {
            let dirty = held.dirty;
            let (value, text) = element.nearest_in_range(Some(held.value));
            RangeData { value, text, dirty }
        }
        _ => element.clean_range(),
    };
    element.special_data = SpecialElementData::Range(Box::new(data));
}
