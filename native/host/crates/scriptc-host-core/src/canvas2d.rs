//! A canvas element's 2D context: rectangles, paths, image data and text measuring, drawn in memory and shown as the
//! element's image, or kept for an OffscreenCanvas. Drawing text, patterns and gradients, clipping, shadows, filters and composite operations
//! are not here: their methods are absent, so a call fails as an unknown method does, and a style this context does not
//! draw is refused when it is set. Coordinates of `fillRect` and `clearRect` on whole pixels take a direct path;
//! everything else goes through the CPU painter (vello_cpu), one operation at a time.
use super::*;
use anyrender::PaintScene;
use blitz_dom::node::{ImageData, RasterImageData, SpecialElementData};
use peniko::kurbo::{Affine, Arc, BezPath, Cap, Join, Point, Rect, Shape, Stroke, Vec2};
use std::collections::HashMap;

pub const METHODS: &[&str] = &[
    "fillRect", "clearRect", "strokeRect", "beginPath", "closePath", "moveTo", "lineTo", "quadraticCurveTo", "bezierCurveTo", "rect", "arc", "fill", "stroke",
    "save", "restore", "scale", "translate", "rotate", "transform", "setTransform", "resetTransform", "createImageData", "getImageData", "putImageData", "measureText",
    "setLineDash", "getLineDash", "reset", "drawImage",
];

#[derive(Clone)]
struct State {
    fill: peniko::Color,
    stroke: peniko::Color,
    fill_text: String,
    stroke_text: String,
    line_width: f64,
    cap: Cap,
    join: Join,
    miter: f64,
    dash: Vec<f64>,
    dash_offset: f64,
    alpha: f32,
    font: String,
    letter_spacing: String,
    /// textAlign, textBaseline: kept for a reader, as no text is drawn.
    text: [String; 2],
    transform: Affine,
    /// imageSmoothingEnabled.
    smooth: bool,
}

impl Default for State {
    fn default() -> State {
        State {
            fill: peniko::Color::BLACK,
            stroke: peniko::Color::BLACK,
            fill_text: "#000000".into(),
            stroke_text: "#000000".into(),
            line_width: 1.0,
            cap: Cap::Butt,
            join: Join::Miter,
            miter: 10.0,
            dash: Vec::new(),
            dash_offset: 0.0,
            alpha: 1.0,
            font: "10px sans-serif".into(),
            letter_spacing: "0px".into(),
            text: ["start".into(), "alphabetic".into()],
            transform: Affine::IDENTITY,
            smooth: true,
        }
    }
}

#[derive(Default)]
struct Canvas {
    size: (u32, u32),
    /// Straight (not premultiplied) RGBA, as ImageData has it.
    pixels: Vec<u8>,
    dirty: bool,
    state: State,
    saved: Vec<State>,
    path: BezPath,
    /// An OffscreenCanvas's object (not held: its entry goes with it), and whether its context holds it.
    owner: u64,
    held: bool,
}

thread_local! {
    static CANVASES: RefCell<HashMap<NodeId, Canvas>> = RefCell::new(HashMap::new());
}

fn size_of(d: &Dom, n: NodeId) -> (u32, u32) {
    let side = |name: &str, default: u32| d.read_attr(n, name).and_then(|v| v.trim().parse::<u32>().ok()).unwrap_or(default);
    (side("width", 300), side("height", 150))
}

/// An OffscreenCanvas's bitmap goes by a number above every node's.
const OFFSCREEN: u64 = 1 << 62;

fn is_offscreen(n: NodeId) -> bool {
    n.as_u64() > OFFSCREEN
}

impl Canvas {
    fn blank(size: (u32, u32)) -> Canvas {
        Canvas { size, pixels: vec![0; size.0 as usize * size.1 as usize * 4], dirty: true, ..Canvas::default() }
    }
}

/// An OffscreenCanvas's `getContext("2d")`: the context holds the canvas.
pub fn offscreen(canvas: &crate::render_thread::Canvas, owner: u64) -> Value {
    thread_local!(static LAST: std::cell::Cell<u64> = const { std::cell::Cell::new(OFFSCREEN) });
    if canvas.id.get() == 0 {
        LAST.set(LAST.get() + 1);
        canvas.id.set(LAST.get());
    }
    let n = NodeId::from_u64(canvas.id.get());
    let held = CANVASES.with(|all| {
        let mut all = all.borrow_mut();
        let c = all.entry(n).or_insert_with(|| Canvas::blank(canvas.size()));
        c.owner = owner;
        std::mem::replace(&mut c.held, true)
    });
    if !held {
        objects::retain(owner);
    }
    objects::aux_value(Aux::Canvas2d(n))
}

pub fn context_freed(n: NodeId) {
    if !is_offscreen(n) {
        return;
    }
    let owner = CANVASES.with(|all| all.borrow_mut().get_mut(&n).filter(|c| c.held).map(|c| {
        c.held = false;
        c.owner
    }));
    if let Some(owner) = owner {
        objects::release(owner);
    }
}

pub fn offscreen_freed(id: u64) {
    let _gone = CANVASES.with(|all| all.borrow_mut().remove(&NodeId::from_u64(id)));
}

/// The bitmap starts over, at `size` when given.
pub fn restart(n: NodeId, size: Option<(u32, u32)>) {
    CANVASES.with(|all| {
        if let Some(c) = all.borrow_mut().get_mut(&n) {
            *c = Canvas { owner: c.owner, held: c.held, ..Canvas::blank(size.unwrap_or(c.size)) };
        }
    });
}

/// The bitmap now; None for a canvas with no 2D context.
pub fn pixels(n: NodeId) -> Option<crate::bitmap::Pixels> {
    CANVASES.with(|all| all.borrow().get(&n).filter(|c| !c.pixels.is_empty()).map(|c| crate::bitmap::Pixels { width: c.size.0, height: c.size.1, rgba: std::sync::Arc::new(c.pixels.clone()), premultiplied: false }))
}

/// `canvas.getContext("2d")`.
pub fn context(n: NodeId) -> Value {
    CANVASES.with(|all| {
        all.borrow_mut().entry(n).or_insert_with(|| {
            let size = with(|d| size_of(d, n));
            Canvas { size, pixels: vec![0; size.0 as usize * size.1 as usize * 4], dirty: true, ..Canvas::default() }
        });
    });
    objects::aux_value(Aux::Canvas2d(n))
}

pub fn has(n: NodeId) -> bool {
    CANVASES.with(|all| all.borrow().contains_key(&n))
}

/// `canvas.width = w` (or height), any value: the bitmap and the state start over.
pub fn resized(d: &Dom, n: NodeId) {
    CANVASES.with(|all| {
        if let Some(c) = all.borrow_mut().get_mut(&n) {
            let size = size_of(d, n);
            *c = Canvas { size, pixels: vec![0; size.0 as usize * size.1 as usize * 4], dirty: true, ..Canvas::default() };
            repaint();
        }
    });
}

/// The canvases drawn to since the last frame: their bitmaps become their elements' images.
pub fn flush(d: &mut Dom) {
    CANVASES.with(|all| {
        for (n, c) in all.borrow_mut().iter_mut().filter(|(_, c)| c.dirty) {
            c.dirty = false;
            if let Some(e) = d.doc.get_node_mut(*n).and_then(|node| node.element_data_mut()) {
                e.special_data = if c.pixels.is_empty() { SpecialElementData::None } else { SpecialElementData::Image(Box::new(ImageData::Raster(RasterImageData::new(c.size.0, c.size.1, std::sync::Arc::new(c.pixels.clone()))))) };
            }
        }
    });
}

fn edit<R>(n: NodeId, f: impl FnOnce(&mut Canvas) -> R) -> R {
    CANVASES.with(|all| f(all.borrow_mut().entry(n).or_default()))
}

fn color_text(c: peniko::Color) -> String {
    let [r, g, b, a] = c.to_rgba8().to_u8_array();
    if a == 255 {
        return format!("#{r:02x}{g:02x}{b:02x}");
    }
    // Two decimals when they read back as the same byte, else three, as browsers write an alpha.
    let alpha = f64::from(a) / 255.0;
    let two = (alpha * 100.0).round() / 100.0;
    let alpha = if (two * 255.0).round() == f64::from(a) { two } else { (alpha * 1000.0).round() / 1000.0 };
    format!("rgba({r}, {g}, {b}, {alpha})")
}

pub fn get(n: NodeId, name: &str) -> Option<Value> {
    let s = |v: &str| Some(Value::Str(v.into()));
    edit(n, |c| match name {
        "canvas" if is_offscreen(n) => Some(Value::Object(c.owner)),
        "canvas" => Some(node_value(Some(n))),
        "imageSmoothingEnabled" => Some(Value::Bool(c.state.smooth)),
        "imageSmoothingQuality" => s("low"),
        "fillStyle" => s(&c.state.fill_text),
        "strokeStyle" => s(&c.state.stroke_text),
        "lineWidth" => Some(Value::Number(c.state.line_width)),
        "miterLimit" => Some(Value::Number(c.state.miter)),
        "lineDashOffset" => Some(Value::Number(c.state.dash_offset)),
        "lineCap" => s(match c.state.cap { Cap::Butt => "butt", Cap::Round => "round", Cap::Square => "square" }),
        "lineJoin" => s(match c.state.join { Join::Miter => "miter", Join::Round => "round", Join::Bevel => "bevel" }),
        "globalAlpha" => Some(Value::Number(f64::from(c.state.alpha))),
        "globalCompositeOperation" => s("source-over"),
        "font" => s(&c.state.font),
        "letterSpacing" => s(&c.state.letter_spacing),
        "textAlign" => s(&c.state.text[0]),
        "textBaseline" => s(&c.state.text[1]),
        _ => None,
    })
}

pub fn set(n: NodeId, name: &str, value: &Value) -> Result<(), String> {
    let text = objects::to_display(value);
    let number = match value { Value::Number(x) if x.is_finite() => Some(*x), _ => text.parse::<f64>().ok().filter(|x| x.is_finite()) };
    // A font a browser can't parse leaves the old one.
    let font_ok = name != "font" || with(|d| d.doc.css_declaration_is_valid("font", &text));
    edit(n, |c| {
        let st = &mut c.state;
        match name {
            "fillStyle" | "strokeStyle" => {
                if matches!(value, Value::Object(_)) {
                    return Err(format!("canvas 2D natively: {name} takes a colour, not a gradient or a pattern"));
                }
                if let Ok(color) = peniko::color::parse_color(&text) {
                    let color: peniko::Color = color.to_alpha_color();
                    if name == "fillStyle" { (st.fill, st.fill_text) = (color, color_text(color)) } else { (st.stroke, st.stroke_text) = (color, color_text(color)) }
                }
            }
            "imageSmoothingEnabled" => st.smooth = truthy(value),
            "lineWidth" => st.line_width = number.filter(|x| *x > 0.0).unwrap_or(st.line_width),
            "miterLimit" => st.miter = number.filter(|x| *x > 0.0).unwrap_or(st.miter),
            "lineDashOffset" => st.dash_offset = number.unwrap_or(st.dash_offset),
            "globalAlpha" => st.alpha = number.filter(|x| (0.0..=1.0).contains(x)).map_or(st.alpha, |x| x as f32),
            "lineCap" => st.cap = match text.as_str() { "butt" => Cap::Butt, "round" => Cap::Round, "square" => Cap::Square, _ => st.cap },
            "lineJoin" => st.join = match text.as_str() { "miter" => Join::Miter, "round" => Join::Round, "bevel" => Join::Bevel, _ => st.join },
            "font" if font_ok => st.font = text,
            "letterSpacing" => st.letter_spacing = text,
            "textAlign" => st.text[0] = text,
            "textBaseline" => st.text[1] = text,
            "globalCompositeOperation" if text != "source-over" => return Err(format!("canvas 2D natively: globalCompositeOperation '{text}' is not supported")),
            _ => {}
        }
        Ok(())
    })
}

fn with_alpha(c: peniko::Color, alpha: f32) -> peniko::Color {
    c.multiply_alpha(alpha)
}

/// One operation through the CPU painter, over the bitmap as it is.
fn paint(c: &mut Canvas, draw: impl FnOnce(&mut anyrender::Scene)) {
    let (w, h) = c.size;
    if w == 0 || h == 0 {
        return;
    }
    let mut scene = anyrender::Scene::new();
    draw(&mut scene);
    let over = anyrender::render_to_buffer::<anyrender_vello_cpu::VelloCpuImageRenderer, _>(|s| s.append_scene(scene, Affine::IDENTITY), w, h);
    for (dst, src) in c.pixels.chunks_exact_mut(4).zip(over.chunks_exact(4)) {
        // The painter's bytes are premultiplied.
        if src[3] != 0 {
            blend(dst, [src[0], src[1], src[2]], src[3], true);
        }
    }
    c.dirty = true;
}

/// Source over a straight pixel. `pre`: the source colour is already multiplied by its alpha.
fn blend(dst: &mut [u8], rgb: [u8; 3], alpha: u8, pre: bool) {
    let (sa, da) = (f32::from(alpha) / 255.0, f32::from(dst[3]) / 255.0);
    let out = sa + da * (1.0 - sa);
    for i in 0..3 {
        let s = f32::from(rgb[i]) * if pre { 1.0 } else { sa };
        dst[i] = ((s + f32::from(dst[i]) * da * (1.0 - sa)) / out).round().clamp(0.0, 255.0) as u8;
    }
    dst[3] = (out * 255.0).round() as u8;
}

/// The whole-pixel box of a rectangle under the state's transform, cut to the bitmap; None when an edge falls inside a pixel.
fn whole(c: &Canvas, r: Rect) -> Option<[usize; 4]> {
    let [a, b, cc, d, _, _] = c.state.transform.as_coeffs();
    if b != 0.0 || cc != 0.0 || a == 0.0 || d == 0.0 {
        return None;
    }
    let r = c.state.transform.transform_rect_bbox(r);
    let near = |v: f64| (v - v.round()).abs() < 1e-6;
    (near(r.x0) && near(r.y0) && near(r.x1) && near(r.y1)).then(|| {
        let cut = |v: f64, max: u32| v.round().clamp(0.0, f64::from(max)) as usize;
        [cut(r.x0, c.size.0), cut(r.y0, c.size.1), cut(r.x1, c.size.0), cut(r.y1, c.size.1)]
    })
}

fn fill_rect(c: &mut Canvas, r: Rect) {
    let color = with_alpha(c.state.fill, c.state.alpha);
    if let Some([x0, y0, x1, y1]) = whole(c, r) {
        let [red, green, blue, alpha] = color.to_rgba8().to_u8_array();
        if alpha == 0 {
            return;
        }
        for y in y0..y1 {
            let row = y * c.size.0 as usize;
            for px in c.pixels[(row + x0) * 4..(row + x1.max(x0)) * 4].chunks_exact_mut(4) {
                if alpha == 255 { px.copy_from_slice(&[red, green, blue, 255]) } else { blend(px, [red, green, blue], alpha, false) }
            }
        }
        c.dirty = true;
        return;
    }
    let t = c.state.transform;
    paint(c, |s| s.fill(peniko::Fill::NonZero, t, color, None, &r));
}

fn clear_rect(c: &mut Canvas, r: Rect) {
    if let Some([x0, y0, x1, y1]) = whole(c, r) {
        for y in y0..y1 {
            let row = y * c.size.0 as usize;
            c.pixels[(row + x0) * 4..(row + x1.max(x0)) * 4].fill(0);
        }
    } else {
        // Coverage of the cleared shape, taken from what is there.
        let (w, h) = c.size;
        if w == 0 || h == 0 {
            return;
        }
        let t = c.state.transform;
        let gone = anyrender::render_to_buffer::<anyrender_vello_cpu::VelloCpuImageRenderer, _>(|s| s.fill(peniko::Fill::NonZero, t, peniko::Color::BLACK, None, &r), w, h);
        for (dst, src) in c.pixels.chunks_exact_mut(4).zip(gone.chunks_exact(4)) {
            dst[3] = (u32::from(dst[3]) * u32::from(255 - src[3]) / 255) as u8;
        }
    }
    c.dirty = true;
}

fn stroke_path(c: &mut Canvas, path: &BezPath) {
    let st = &c.state;
    let mut style = Stroke::new(st.line_width).with_caps(st.cap).with_join(st.join).with_miter_limit(st.miter);
    if !st.dash.is_empty() {
        style = style.with_dashes(st.dash_offset, st.dash.iter().copied());
    }
    let color = with_alpha(st.stroke, st.alpha);
    // The path is in bitmap space already; the pen takes the transform.
    let (t, local) = (st.transform, if st.transform.determinant() == 0.0 { return } else { st.transform.inverse() * path.clone() });
    paint(c, |s| s.stroke(&style, t, color, None, &local));
}

/// `image`'s part `from` (x, y, width, height) drawn into the box `to`.
fn draw_image(c: &mut Canvas, image: &crate::bitmap::Pixels, from: [f64; 4], to: [f64; 4]) {
    let (iw, ih) = (f64::from(image.width), f64::from(image.height));
    let part = Rect::new(from[0], from[1], from[0] + from[2], from[1] + from[3]).abs();
    let place = Rect::new(to[0], to[1], to[0] + to[2], to[1] + to[3]).abs();
    let all = Rect::new(0.0, 0.0, iw, ih);
    // Pixel for pixel, on whole pixels: what a canvas that stores multiplied colours makes of it, so a colour under
    // alpha 0 is gone and one under a low alpha is rounded, as in a browser.
    let t = c.state.transform.as_coeffs();
    let shift = (t[4], t[5]);
    let fits = t[..4] == [1.0, 0.0, 0.0, 1.0] && place.size() == part.size() && all.contains_rect(part);
    if fits && [part.x0, part.y0, place.x0 + shift.0, place.y0 + shift.1, part.width(), part.height()].iter().all(|v| v.fract() == 0.0) {
        let alpha = (c.state.alpha * 255.0).round() as u32;
        let (dx, dy) = ((place.x0 + shift.0) as i64, (place.y0 + shift.1) as i64);
        let (width, height) = (i64::from(c.size.0), i64::from(c.size.1));
        for row in 0..part.height() as i64 {
            let y = dy + row;
            if y < 0 || y >= height {
                continue;
            }
            for col in (-dx).max(0)..(part.width() as i64).min(width - dx) {
                let at = ((part.y0 as i64 + row) * i64::from(image.width) + part.x0 as i64 + col) as usize * 4;
                let mut s: [u8; 4] = image.rgba[at..at + 4].try_into().unwrap_or_default();
                if !image.premultiplied {
                    crate::bitmap::premultiply_rows(&mut s);
                }
                if alpha != 255 {
                    s = s.map(|v| ((u32::from(v) * alpha + 127) / 255) as u8);
                }
                let to = ((y * width + dx + col) * 4) as usize;
                let dst = &mut c.pixels[to..to + 4];
                if s[3] != 255 && dst[3] != 0 {
                    crate::bitmap::premultiply_rows(dst);
                    let left = 255 - u32::from(s[3]);
                    for i in 0..4 {
                        s[i] = (u32::from(s[i]) + (u32::from(dst[i]) * left + 127) / 255).min(255) as u8;
                    }
                }
                crate::bitmap::unpremultiply_rows(&mut s);
                dst.copy_from_slice(&s);
            }
        }
        c.dirty = true;
        return;
    }
    let image = peniko::ImageData {
        data: peniko::Blob::new(image.rgba.clone()),
        format: peniko::ImageFormat::Rgba8,
        alpha_type: if image.premultiplied { peniko::ImageAlphaType::AlphaPremultiplied } else { peniko::ImageAlphaType::Alpha },
        width: image.width,
        height: image.height,
    };
    let quality = if c.state.smooth { peniko::ImageQuality::Medium } else { peniko::ImageQuality::Low };
    let brush = peniko::ImageBrush { image, sampler: peniko::ImageSampler::new().with_quality(quality).with_alpha(c.state.alpha) };
    // The whole image's place, of which the part's box shows.
    let (sx, sy) = (place.width() / part.width(), place.height() / part.height());
    let whole = Affine::translate((place.x0 - part.x0 * sx, place.y0 - part.y0 * sy)) * Affine::scale_non_uniform(sx, sy);
    let shown = part.intersect(all);
    let t = c.state.transform * whole;
    paint(c, |s| s.fill(peniko::Fill::NonZero, t, brush.as_ref(), None, &shown));
}

fn image_data(w: u32, h: u32, data: Vec<u8>) -> Result<Value, String> {
    image_data_over(w, h, crate::values::new_bytes(crate::values::typed_array_elem("Uint8ClampedArray").unwrap_or(0), data))
}

fn image_data_over(w: u32, h: u32, data: Value) -> Result<Value, String> {
    let out = crate::values::new_object();
    let Value::Object(r) = &out else { return Err("no object".into()) };
    for (k, v) in [("width", Value::Number(f64::from(w))), ("height", Value::Number(f64::from(h))), ("data", data), ("colorSpace", Value::Str("srgb".into()))] {
        crate::values::set(*r, k, v)?;
    }
    Ok(out)
}

/// `new ImageData(width, height)`, or `new ImageData(data, width[, height])`, which keeps `data` itself.
pub fn construct_image_data(args: &[Value]) -> Result<Value, String> {
    let fail = |name: &str, what: &str| Err(dom_error(name, &format!("Failed to construct 'ImageData': {what}")));
    if args.len() < 2 {
        return Err(format!("Failed to construct 'ImageData': 2 arguments required, but only {} present.", args.len()));
    }
    let side = |i: usize| args.get(i).filter(|v| !matches!(v, Value::Undefined)).map(|v| crate::values::to_number(v) as u32);
    let bytes = match &args[0] {
        Value::Object(r) => crate::values::bytes_of(*r).map(|(_, b)| b.len()),
        _ => None,
    };
    let Some(len) = bytes else {
        let (w, h) = (side(0).unwrap_or(0), side(1).unwrap_or(0));
        if w == 0 || h == 0 {
            return fail("IndexSizeError", &format!("The source {} is zero or not a number.", if w == 0 { "width" } else { "height" }));
        }
        return image_data(w, h, vec![0; w as usize * h as usize * 4]);
    };
    let w = side(1).unwrap_or(0);
    if len == 0 || len % 4 != 0 {
        return fail("InvalidStateError", if len == 0 { "The input data has zero elements." } else { "The input data length is not a multiple of 4." });
    }
    if w == 0 || len / 4 % w as usize != 0 {
        return fail("IndexSizeError", if w == 0 { "The source width is zero or not a number." } else { "The input data length is not a multiple of (4 * width)." });
    }
    let h = (len / 4 / w as usize) as u32;
    if side(2).is_some_and(|given| given != h) {
        return fail("IndexSizeError", "The input data length is not equal to (4 * width * height).");
    }
    image_data_over(w, h, args[0].clone())
}

pub fn call(n: NodeId, name: &str, args: &[Value]) -> Result<Value, String> {
    let nums: Vec<f64> = args.iter().map(|v| match v { Value::Number(x) => *x, Value::Undefined => f64::NAN, v => crate::values::to_number(v) }).collect();
    let num = |i: usize| nums.get(i).copied().unwrap_or(f64::NAN);
    let need = |k: usize| if args.len() < k { Err(format!("Failed to execute '{name}' on 'CanvasRenderingContext2D': {k} arguments required, but only {} present.", args.len())) } else { Ok(()) };
    let rect = || Rect::new(num(0), num(1), num(0) + num(2), num(1) + num(3)).abs();
    let point = |t: Affine, i: usize| t * Point::new(num(i), num(i + 1));
    // A coordinate that isn't a number draws nothing.
    let finite = |k: usize| (0..k).all(|i| num(i).is_finite());
    match name {
        "measureText" => {
            need(1)?;
            let (font, spacing) = edit(n, |c| (c.state.font.clone(), c.state.letter_spacing.clone()));
            let m = with(|d| d.doc.measure_text(&font, &spacing, &objects::to_display(&args[0])));
            let out = crate::values::new_object();
            if let Value::Object(r) = &out {
                for (k, v) in [("width", m.width), ("actualBoundingBoxLeft", 0.0), ("actualBoundingBoxRight", m.width), ("fontBoundingBoxAscent", m.ascent), ("fontBoundingBoxDescent", m.descent), ("actualBoundingBoxAscent", m.ascent), ("actualBoundingBoxDescent", m.descent)] {
                    crate::values::set(*r, k, Value::Number(f64::from(v)))?;
                }
            }
            return Ok(out);
        }
        "createImageData" => {
            let (w, h) = match args.first() {
                Some(Value::Object(r)) => (crate::values::get(*r, "width")?.map_or(0.0, |v| crate::values::to_number(&v)), crate::values::get(*r, "height")?.map_or(0.0, |v| crate::values::to_number(&v))),
                _ => (num(0).abs(), num(1).abs()),
            };
            if !(w >= 1.0 && h >= 1.0) {
                return Err(dom_error("IndexSizeError", "createImageData: the width and the height must not be zero"));
            }
            return image_data(w as u32, h as u32, vec![0; w as usize * h as usize * 4]);
        }
        "getImageData" => {
            need(4)?;
            let (x, y, w, h) = (num(0) as i64, num(1) as i64, num(2) as i64, num(3) as i64);
            if w <= 0 || h <= 0 {
                return Err(dom_error("IndexSizeError", "getImageData: the width and the height must be above zero"));
            }
            let out = edit(n, |c| {
                let mut out = vec![0u8; (w * h * 4) as usize];
                for row in 0..h {
                    for col in 0..w {
                        let (sx, sy) = (x + col, y + row);
                        if sx >= 0 && sy >= 0 && sx < i64::from(c.size.0) && sy < i64::from(c.size.1) {
                            let (from, to) = (((sy * i64::from(c.size.0) + sx) * 4) as usize, ((row * w + col) * 4) as usize);
                            out[to..to + 4].copy_from_slice(&c.pixels[from..from + 4]);
                        }
                    }
                }
                out
            });
            return image_data(w as u32, h as u32, out);
        }
        "putImageData" => {
            need(3)?;
            let Some(Value::Object(r)) = args.first() else { return Err("Failed to execute 'putImageData' on 'CanvasRenderingContext2D': parameter 1 is not of type 'ImageData'.".into()) };
            let side = |k: &str| crate::values::get(*r, k).ok().flatten().map_or(0.0, |v| crate::values::to_number(&v)) as i64;
            let (w, h) = (side("width"), side("height"));
            let data = match crate::values::get(*r, "data")? {
                Some(Value::Object(b)) => crate::values::bytes_of(b).map(|(_, b)| b),
                _ => None,
            }
            .filter(|b| b.len() as i64 >= w * h * 4)
            .ok_or("Failed to execute 'putImageData' on 'CanvasRenderingContext2D': parameter 1 is not of type 'ImageData'.")?;
            let (dx, dy) = (num(1) as i64, num(2) as i64);
            let (x0, y0, dw, dh) = if args.len() >= 7 { (num(3) as i64, num(4) as i64, num(5) as i64, num(6) as i64) } else { (0, 0, w, h) };
            edit(n, |c| {
                for y in y0.max(0)..(y0 + dh).min(h) {
                    for x in x0.max(0)..(x0 + dw).min(w) {
                        let (tx, ty) = (dx + x, dy + y);
                        if tx >= 0 && ty >= 0 && tx < i64::from(c.size.0) && ty < i64::from(c.size.1) {
                            let (from, to) = (((y * w + x) * 4) as usize, ((ty * i64::from(c.size.0) + tx) * 4) as usize);
                            let to = &mut c.pixels[to..to + 4];
                            to.copy_from_slice(&data[from..from + 4]);
                            // A browser's canvas is premultiplied: a colour under a low alpha comes back rounded.
                            if to[3] != 255 {
                                crate::bitmap::premultiply_rows(to);
                                crate::bitmap::unpremultiply_rows(to);
                            }
                        }
                    }
                }
                c.dirty = true;
            });
            if !is_offscreen(n) {
                repaint();
            }
            return Ok(Value::Undefined);
        }
        "drawImage" => {
            need(3)?;
            let Some(image) = crate::images::pixels(&args[0]) else {
                return Err("Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The provided value is not of type '(CSSImageValue or HTMLCanvasElement or HTMLImageElement or HTMLVideoElement or ImageBitmap or OffscreenCanvas or SVGImageElement or VideoFrame)'.".into());
            };
            // An image not loaded yet draws nothing.
            let Some(image) = image else {
                return if objects::bitmap_pixels(&args[0]).is_some() { Err(dom_error("InvalidStateError", "Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The image source is detached.")) } else { Ok(Value::Undefined) };
            };
            let (w, h) = (f64::from(image.width), f64::from(image.height));
            let (from, to) = match args.len() {
                9.. => ([num(1), num(2), num(3), num(4)], [num(5), num(6), num(7), num(8)]),
                5.. => ([0.0, 0.0, w, h], [num(1), num(2), num(3), num(4)]),
                _ => ([0.0, 0.0, w, h], [num(1), num(2), w, h]),
            };
            if from.iter().chain(&to).all(|x| x.is_finite()) && from[2] != 0.0 && from[3] != 0.0 {
                edit(n, |c| draw_image(c, &image, from, to));
                if !is_offscreen(n) {
                    repaint();
                }
            }
            return Ok(Value::Undefined);
        }
        "getLineDash" => return Ok(crate::values::new_array(&edit(n, |c| c.state.dash.iter().map(|x| Value::Number(*x)).collect::<Vec<_>>()))),
        "setLineDash" => {
            let Some(Value::Object(r)) = args.first() else { return Ok(Value::Undefined) };
            let count = crate::values::get(*r, "length")?.map_or(0.0, |v| crate::values::to_number(&v)) as usize;
            let mut dash = Vec::new();
            for i in 0..count {
                dash.push(crate::values::get(*r, &i.to_string())?.map_or(f64::NAN, |v| crate::values::to_number(&v)));
            }
            if dash.iter().all(|x| x.is_finite() && *x >= 0.0) {
                if dash.len() % 2 == 1 {
                    dash.extend(dash.clone());
                }
                edit(n, |c| c.state.dash = dash);
            }
            return Ok(Value::Undefined);
        }
        _ => {}
    }
    edit(n, |c| {
        let t = c.state.transform;
        match name {
            "fillRect" if finite(4) => fill_rect(c, rect()),
            "clearRect" if finite(4) => clear_rect(c, rect()),
            "strokeRect" if finite(4) => stroke_path(c, &(t * rect().to_path(0.1))),
            "beginPath" => c.path = BezPath::new(),
            "closePath" => if !c.path.elements().is_empty() { c.path.close_path() },
            "moveTo" if finite(2) => c.path.move_to(point(t, 0)),
            "lineTo" if finite(2) => if c.path.elements().is_empty() { c.path.move_to(point(t, 0)) } else { c.path.line_to(point(t, 0)) },
            "quadraticCurveTo" if finite(4) => {
                if c.path.elements().is_empty() {
                    c.path.move_to(point(t, 0));
                }
                c.path.quad_to(point(t, 0), point(t, 2));
            }
            "bezierCurveTo" if finite(6) => {
                if c.path.elements().is_empty() {
                    c.path.move_to(point(t, 0));
                }
                c.path.curve_to(point(t, 0), point(t, 2), point(t, 4));
            }
            "rect" if finite(4) => {
                let (x, y, w, h) = (num(0), num(1), num(2), num(3));
                c.path.move_to(t * Point::new(x, y));
                for p in [(x + w, y), (x + w, y + h), (x, y + h)] {
                    c.path.line_to(t * Point::new(p.0, p.1));
                }
                c.path.close_path();
            }
            "arc" if finite(5) => {
                let (from, to, back) = (num(3), num(4), args.get(5).is_some_and(truthy));
                let turn = std::f64::consts::TAU;
                let sweep = match (back, to - from) {
                    (false, d) if d >= turn => turn,
                    (true, d) if d <= -turn => -turn,
                    (false, d) => d.rem_euclid(turn),
                    (true, d) => -(-d).rem_euclid(turn),
                };
                let arc = Arc { center: Point::new(num(0), num(1)), radii: Vec2::new(num(2), num(2)), start_angle: from, sweep_angle: sweep, x_rotation: 0.0 };
                for (i, e) in (t * arc.to_path(0.1)).into_iter().enumerate() {
                    match e {
                        peniko::kurbo::PathEl::MoveTo(p) if i == 0 && !c.path.elements().is_empty() => c.path.line_to(p),
                        e => c.path.push(e),
                    }
                }
            }
            "fill" => {
                let (color, path) = (with_alpha(c.state.fill, c.state.alpha), c.path.clone());
                let rule = if args.first().is_some_and(|v| matches!(v, Value::Str(s) if s == "evenodd")) { peniko::Fill::EvenOdd } else { peniko::Fill::NonZero };
                paint(c, |s| s.fill(rule, Affine::IDENTITY, color, None, &path));
            }
            "stroke" => {
                let path = c.path.clone();
                stroke_path(c, &path);
            }
            "save" => c.saved.push(c.state.clone()),
            "restore" => if let Some(s) = c.saved.pop() { c.state = s },
            "scale" if finite(2) => c.state.transform = t * Affine::scale_non_uniform(num(0), num(1)),
            "translate" if finite(2) => c.state.transform = t * Affine::translate((num(0), num(1))),
            "rotate" if finite(1) => c.state.transform = t * Affine::rotate(num(0)),
            "transform" if finite(6) => c.state.transform = t * Affine::new([num(0), num(1), num(2), num(3), num(4), num(5)]),
            "setTransform" if finite(6) => c.state.transform = Affine::new([num(0), num(1), num(2), num(3), num(4), num(5)]),
            "resetTransform" => c.state.transform = Affine::IDENTITY,
            "reset" => *c = Canvas { owner: c.owner, held: c.held, ..Canvas::blank(c.size) },
            _ => {}
        }
        if c.dirty && !is_offscreen(n) {
            repaint();
        }
    });
    Ok(Value::Undefined)
}
