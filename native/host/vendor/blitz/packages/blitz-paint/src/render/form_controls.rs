use super::ElementCx;
use crate::color::{Color, ToColorColor as _};
use anyrender::PaintScene;
use blitz_dom::local_name;
use kurbo::{Affine, BezPath, Cap, Circle, Join, Point, Stroke};
use peniko::Fill;
use style::dom::TElement as _;

impl ElementCx<'_, '_> {
    /// [fork] A drop-down select's line: the selected option's label and, unless `appearance: none`, Chromium's arrow.
    pub(super) fn draw_select(&self, scene: &mut impl PaintScene) {
        let Some(label) = self.element.select_data().and_then(|s| s.label.as_deref()) else {
            return;
        };
        let native = self.style.clone_appearance() != style::values::specified::box_::Appearance::None;
        let content = self.frame.content_box;
        let (start, end) = if native {
            (f64::from(blitz_dom::select::LABEL_START) * self.scale, f64::from(blitz_dom::select::LABEL_END) * self.scale)
        } else {
            (0.0, 0.0)
        };
        let color = self.style.clone_color().as_srgb_color();
        let room = kurbo::Rect::new(content.x0 + start, self.frame.padding_box.y0, (content.x1 - end).max(content.x0 + start), self.frame.padding_box.y1);
        let free = (room.width() - f64::from(label.full_width())).max(0.0);
        let x = {
            use style::values::specified::text::TextAlignKeyword as T;
            match self.style.clone_text_align() {
                T::Center | T::MozCenter => free / 2.0,
                T::Right | T::MozRight | T::End => free,
                _ => 0.0,
            }
        };
        let y = content.y0 + (content.height() - f64::from(label.height())) / 2.0;
        scene.push_clip_layer(Fill::NonZero, self.transform, &room);
        crate::text::fill_glyph_shapes(scene, label.lines(), self.transform * Affine::translate((room.x0 + x, y)), color);
        scene.pop_layer();
        if native {
            let (cx, cy) = (self.frame.padding_box.x1 - 8.5 * self.scale, content.center().y);
            let s = self.scale;
            let mut path = BezPath::new();
            path.move_to((cx - 3.5 * s, cy - 1.75 * s));
            path.line_to((cx, cy + 1.75 * s));
            path.line_to((cx + 3.5 * s, cy - 1.75 * s));
            let stroke = Stroke { width: 2.0 * s, join: Join::Miter, miter_limit: 10.0, start_cap: Cap::Butt, end_cap: Cap::Butt, dash_pattern: Default::default(), dash_offset: 0.0 };
            scene.stroke(&stroke, self.transform, color, None, &path);
        }
    }

    pub(super) fn draw_input(&self, scene: &mut impl PaintScene) {
        if self.node.local_name() != "input" {
            return;
        }
        let native = self.style.clone_appearance() != style::values::specified::box_::Appearance::None;
        if blitz_dom::range::is_range(self.element) {
            self.draw_range(scene, native);
            return;
        }
        if blitz_dom::color_input::is_color(self.element) {
            self.draw_color(scene);
            return;
        }
        // [fork] `appearance: none`: the author draws the control (its box, background, border and
        // pseudo-elements); no native checkbox or radio over it.
        let Some(checked) = self.element.checkbox_input_checked().filter(|_| native) else {
            return;
        };
        let look = ControlLook::of(self);
        let side = self.frame.border_box.width().min(self.frame.border_box.height());
        let frame = kurbo::Rect::from_center_size(self.frame.border_box.center(), (side, side));
        // Chromium draws a control for a 13 px box and scales its border with the zoom only.
        let line = self.scale;
        let t = self.transform;
        if self.node.attr(local_name!("type")).is_some_and(|t| t.eq_ignore_ascii_case("radio")) {
            let center = frame.center();
            let (outer, rim) = (Circle::new(center, side / 2.0), Circle::new(center, (side - line) / 2.0));
            scene.fill(Fill::NonZero, t, look.fill, None, &outer);
            scene.stroke(&Stroke::new(line), t, if checked { look.accent } else { look.border }, None, &rim);
            if checked {
                scene.fill(Fill::NonZero, t, look.accent, None, &Circle::new(center, side * 0.3));
            }
            return;
        }
        let corner = 2.0 * self.scale;
        if checked {
            scene.fill(Fill::NonZero, t, look.accent, None, &frame.to_rounded_rect(corner));
            let mut tick = BezPath::new();
            tick.move_to((frame.x0 + side * 0.2, frame.y0 + side * 0.5));
            tick.line_to((frame.x0 + side * 0.4, frame.y0 + side * 0.7));
            tick.line_to((frame.x1 - side * 0.2, frame.y0 + side * 0.2));
            scene.stroke(&Stroke { join: Join::Miter, start_cap: Cap::Butt, end_cap: Cap::Butt, ..Stroke::new(side * 0.16) }, t, look.tick, None, &tick);
        } else {
            scene.fill(Fill::NonZero, t, look.fill, None, &frame.to_rounded_rect(corner));
            scene.stroke(&Stroke::new(line), t, look.border, None, &frame.inset(-line / 2.0).to_rounded_rect(corner - line / 2.0));
        }
    }

    /// [fork] A slider: its track, filled up to the thumb's center, and the thumb, which may reach outside a low box. An
    /// author's `appearance: none` takes the track away.
    /// [fork] Chromium's swatch: 2 px from the content box at the sides and 4 px above and below, with a gray line around it.
    fn draw_color(&self, scene: &mut impl PaintScene) {
        let (s, t, content) = (self.scale, self.transform, self.frame.content_box);
        let swatch = content.inset((-2.0 * s, -4.0 * s));
        if swatch.width() <= 0.0 || swatch.height() <= 0.0 {
            return;
        }
        let [r, g, b] = self.element.color_rgb();
        scene.fill(Fill::NonZero, t, Color::from_rgba8(r, g, b, 255), None, &swatch);
        scene.stroke(&Stroke::new(s), t, Color::from_rgba8(0x77, 0x77, 0x77, 255), None, &swatch.inset(-s / 2.0));
    }

    fn draw_range(&self, scene: &mut impl PaintScene, track: bool) {
        let look = ControlLook::of(self);
        let (s, t, content) = (self.scale, self.transform, self.frame.content_box);
        let thumb = f64::from(blitz_dom::range::THUMB) * s;
        let rtl = blitz_dom::range::right_to_left(self.node);
        let place = self.element.range_fraction();
        let at = if rtl { 1.0 - place } else { place };
        let center = Point::new(content.x0 + thumb / 2.0 + at * (content.width() - thumb).max(0.0), content.center().y);
        if track {
            let half = content.height().min(8.0 * s) / 2.0;
            let bar = kurbo::Rect::new(content.x0 + s, center.y - half, content.x1 - s, center.y + half);
            let shape = bar.to_rounded_rect(half.min(4.0 * s));
            scene.fill(Fill::NonZero, t, look.track, None, &shape);
            let done = if rtl { kurbo::Rect::new(center.x, bar.y0, bar.x1, bar.y1) } else { kurbo::Rect::new(bar.x0, bar.y0, center.x, bar.y1) };
            scene.push_clip_layer(Fill::NonZero, t, &done);
            scene.fill(Fill::NonZero, t, look.accent, None, &shape);
            scene.pop_layer();
            scene.stroke(&Stroke::new(s), t, look.track_border, None, &bar.inset(-s / 2.0).to_rounded_rect((half - s / 2.0).max(0.0)));
        }
        scene.fill(Fill::NonZero, t, look.accent, None, &Circle::new(center, thumb / 2.0));
    }
}

/// [fork] Chromium's colors for a native control, from its `accent-color`, `color-scheme` and disabled state.
struct ControlLook {
    accent: Color,
    /// The mark on the accent.
    tick: Color,
    fill: Color,
    border: Color,
    track: Color,
    track_border: Color,
}

impl ControlLook {
    fn of(cx: &ElementCx<'_, '_>) -> Self {
        const fn gray(v: u8, alpha: u8) -> Color {
            Color::from_rgba8(v, v, v, alpha)
        }
        let chosen = match cx.style.clone_accent_color() {
            style::values::generics::color::ColorOrAuto::Color(c) => Some(c.resolve_to_absolute(&cx.style.clone_color()).as_srgb_color()),
            style::values::generics::color::ColorOrAuto::Auto => None,
        };
        use style::values::specified::color::ColorSchemeFlags as Scheme;
        let scheme = cx.style.clone_color_scheme().bits;
        let mut dark = scheme.intersects(Scheme::DARK) && !scheme.intersects(Scheme::LIGHT);
        // An accent too close to the mark's color takes the other scheme's, where that one is further from it.
        if let Some(accent) = chosen {
            let contrast = |on: Color| {
                let (a, b) = (luminance(accent) + 0.05, luminance(on) + 0.05);
                if a > b { a / b } else { b / a }
            };
            let (light, deep) = (contrast(gray(255, 255)), contrast(gray(0x3B, 255)));
            let (now, other) = if dark { (deep, light) } else { (light, deep) };
            if now < 3.0 && now < other {
                dark = !dark;
            }
        }
        let disabled = cx.node.attr(local_name!("disabled")).is_some();
        match (dark, disabled) {
            (false, false) => Self { accent: chosen.unwrap_or(Color::from_rgba8(0, 0x75, 0xFF, 255)), tick: gray(255, 255), fill: gray(255, 255), border: gray(0x76, 255), track: gray(0xEF, 255), track_border: gray(0x76, 0x80) },
            (true, false) => Self { accent: chosen.unwrap_or(Color::from_rgba8(0x99, 0xC8, 0xFF, 255)), tick: gray(0x3B, 255), fill: gray(0x3B, 255), border: gray(0x85, 255), track: gray(0x3B, 255), track_border: gray(0x85, 255) },
            (false, true) => Self { accent: gray(if blitz_dom::range::is_range(cx.element) { 0xCB } else { 0xD1 }, 255), tick: gray(0xED, 255), fill: gray(0xF8, 255), border: gray(0xD1, 255), track: gray(0xEF, 0x4D), track_border: gray(0x76, 0x4D) },
            (true, true) => Self { accent: gray(0x75, 255), tick: gray(0x3B, 255), fill: gray(0x3B, 255), border: gray(0x62, 255), track: gray(0x36, 255), track_border: gray(0x62, 255) },
        }
    }
}

fn luminance(c: Color) -> f64 {
    let [r, g, b, _] = c.components.map(|v| if v <= 0.04045 { f64::from(v) / 12.92 } else { ((f64::from(v) + 0.055) / 1.055).powf(2.4) });
    0.2126 * r + 0.7152 * g + 0.0722 * b
}
