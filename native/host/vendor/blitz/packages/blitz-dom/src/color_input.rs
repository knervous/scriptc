//! [fork] `<input type="color">`: its value, which is always a color as "#rrggbb" (black until something sets one, and for
//! text that is no CSS color, as Chromium has it). blitz-paint draws the swatch (`draw_color`); upstream laid out nothing.

use crate::node::{ElementData, SpecialElementData};
use markup5ever::{LocalName, local_name};

#[derive(Clone)]
pub struct ColorData {
    rgb: [u8; 3],
    /// Script set the value: the `value` attribute no longer does.
    dirty: bool,
}

pub fn is_color(element: &ElementData) -> bool {
    element.name.local == local_name!("input") && element.attr(local_name!("type")).is_some_and(|t| t.eq_ignore_ascii_case("color"))
}

fn parsed(text: &str) -> [u8; 3] {
    let Ok(color) = color::parse_color(text.trim()) else { return [0; 3] };
    let rgba = color.to_alpha_color::<color::Srgb>().to_rgba8();
    [rgba.r, rgba.g, rgba.b]
}

impl ElementData {
    pub fn color_rgb(&self) -> [u8; 3] {
        match &self.special_data {
            SpecialElementData::Color(data) => data.rgb,
            _ => self.attr(local_name!("value")).map_or([0; 3], parsed),
        }
    }

    pub fn color_value(&self) -> String {
        let [r, g, b] = self.color_rgb();
        format!("#{r:02x}{g:02x}{b:02x}")
    }

    pub fn set_color_value(&mut self, text: &str) {
        self.special_data = SpecialElementData::Color(Box::new(ColorData { rgb: parsed(text), dirty: true }));
    }
}

/// An attribute of the element changed: a color input's value follows it.
pub(crate) fn attribute_changed(element: &mut ElementData, name: &LocalName) {
    if !matches!(&**name, "type" | "value") {
        return;
    }
    match &element.special_data {
        SpecialElementData::Color(_) if !is_color(element) => element.special_data = SpecialElementData::None,
        SpecialElementData::Color(held) if held.dirty => {}
        _ if is_color(element) => {
            // A text field that becomes a color input hands over what it held.
            let held = element.text_input_data().map(|t| t.value()).filter(|t| !t.is_empty() && &**name == "type");
            let rgb = held.as_deref().or_else(|| element.attr(local_name!("value"))).map_or([0; 3], parsed);
            element.special_data = SpecialElementData::Color(Box::new(ColorData { rgb, dirty: false }));
        }
        _ => {}
    }
}
