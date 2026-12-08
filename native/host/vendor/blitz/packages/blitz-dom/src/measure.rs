//! [fork] Text measured by a CSS `font` value, outside any element (a canvas's `measureText`): the document's fonts, at
//! the scale and the rounding its own text is laid out with, so a measured width is the width the page shows.

use std::borrow::Cow;

use parley::{FontFamily, FontStyle, FontVariation, FontVariations, FontWeight, StyleProperty};

use crate::BaseDocument;

/// A run's size in CSS pixels.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct TextSize {
    pub width: f32,
    pub ascent: f32,
    pub descent: f32,
}

impl BaseDocument {
    /// `font` is the shorthand (`"bold 12px Menlo, monospace"`); sizes other than px, and one it can't read, count as 10px.
    pub fn measure_text(&mut self, font: &str, letter_spacing: &str, text: &str) -> TextSize {
        let declaration = format!("font: {font}");
        let part = |name: &str| self.style_attr_get_property(&declaration, name);
        let px = |v: &str| v.trim().strip_suffix("px").and_then(|n| n.parse::<f32>().ok());
        let size = px(&part("font-size")).unwrap_or(10.0);
        let weight = match part("font-weight").as_str() {
            "bold" => 700.0,
            w => w.parse().unwrap_or(400.0),
        };
        let style = match part("font-style").as_str() {
            "italic" => FontStyle::Italic,
            s if s.starts_with("oblique") => FontStyle::Oblique(None),
            _ => FontStyle::Normal,
        };
        let family = match part("font-family") {
            f if f.is_empty() => "sans-serif".to_string(),
            f => f,
        };
        let scale = self.viewport().scale();
        let mut font_ctx = self.font_ctx.lock().unwrap();
        let mut builder = self.layout_ctx.ranged_builder(&mut font_ctx, text, scale, true);
        builder.push_default(StyleProperty::FontFamily(FontFamily::Source(Cow::Owned(family))));
        builder.push_default(StyleProperty::FontSize(size));
        // The optical size follows the font size, as for an element's text (stylo_to_parley.rs).
        let opsz = FontVariation { tag: parley::setting::Tag::from_bytes(*b"opsz"), value: size };
        builder.push_default(StyleProperty::FontVariations(FontVariations::List(Cow::Owned(vec![opsz]))));
        builder.push_default(StyleProperty::FontWeight(FontWeight::new(weight)));
        builder.push_default(StyleProperty::FontStyle(style));
        builder.push_default(StyleProperty::LetterSpacing(px(letter_spacing).unwrap_or(0.0)));
        let mut layout = builder.build(text);
        layout.break_all_lines(None);
        let (ascent, descent) = layout.lines().next().and_then(|l| l.runs().next().map(|r| (r.font_metrics().ascent, r.font_metrics().descent))).unwrap_or_default();
        TextSize { width: layout.full_width() / scale, ascent: ascent / scale, descent: descent / scale }
    }
}
