//! Images as a page's script handles them: `createImageBitmap`, the pixels behind any image source (an ImageBitmap, an
//! ImageData, a decoded `<img>`, a canvas), and canvases written out as files (`toDataURL`, `toBlob`, `convertToBlob`).
use crate::bitmap::{self, Pixels};
use crate::objects::{self, Kind, Value};
use crate::{dom, modules, values};
use std::sync::Arc;

fn field(r: u64, name: &str) -> Option<Value> {
    values::get(r, name).ok().flatten().filter(|v| !matches!(v, Value::Undefined))
}

/// An image source's pixels now; None when `v` is no image source, Some(None) when it has no pixels (a closed bitmap, an
/// image not loaded).
pub fn pixels(v: &Value) -> Option<Option<Pixels>> {
    if let Some(p) = objects::bitmap_pixels(v) {
        return Some(p);
    }
    let Value::Object(r) = v else { return None };
    if let Some(n) = objects::node_id(*r) {
        return match dom::tag_of(n).as_deref() {
            Some("img") => Some(dom::image_pixels(n)),
            Some("canvas") => Some(canvas(n)),
            _ => None,
        };
    }
    match objects::kind_of(*r)? {
        Kind::Canvas(c) => Some(offscreen(&c)),
        Kind::Value => {
            let side = |k: &str| field(*r, k).map_or(0.0, |v| values::to_number(&v)) as u32;
            let (width, height) = (side("width"), side("height"));
            let Some(Value::Object(b)) = field(*r, "data") else { return None };
            let (_, rgba) = values::bytes_of(b)?;
            (width > 0 && rgba.len() == width as usize * height as usize * 4).then(|| Some(Pixels { width, height, rgba: Arc::new(rgba), premultiplied: false }))
        }
        _ => None,
    }
}

fn blank(width: u32, height: u32) -> Option<Pixels> {
    (width > 0 && height > 0).then(|| Pixels { width, height, rgba: Arc::new(vec![0; width as usize * height as usize * 4]), premultiplied: false })
}

fn canvas(n: blitz_dom::NodeId) -> Option<Pixels> {
    if let Some(p) = dom::canvas2d::pixels(n) {
        return Some(p);
    }
    #[cfg(feature = "gpu")]
    if let Some(p) = crate::web_gpu::canvas::read(n) {
        return Some(p);
    }
    let (w, h) = dom::canvas_buffer(n)?;
    blank(w, h)
}

fn offscreen(c: &crate::render_thread::Canvas) -> Option<Pixels> {
    let (w, h) = c.size();
    dom::canvas2d::pixels(blitz_dom::NodeId::from_u64(c.id.get())).or_else(|| blank(w, h))
}

fn rejected(name: &str, message: &str) -> Value {
    let p = values::new_promise();
    if let Value::Object(r) = p {
        values::settle(r, true, &values::new_error(name, message));
    }
    p
}

fn resolved(v: &Value) -> Value {
    let p = values::new_promise();
    if let Value::Object(r) = p {
        values::settle(r, false, v);
    }
    p
}

/// What createImageBitmap does to the decoded image: the part taken, its size, its rows' order and its alpha.
struct Shape {
    rect: Option<[f64; 4]>,
    size: (Option<u32>, Option<u32>),
    pixelated: bool,
    flip: bool,
    premultiply: bool,
}

impl Shape {
    fn of(&self, p: Pixels) -> Result<Pixels, (&'static str, String)> {
        let [x, y, w, h] = self.rect.unwrap_or([0.0, 0.0, f64::from(p.width), f64::from(p.height)]);
        // A part outside the image is transparent.
        let (mut width, mut height) = (w as u32, h as u32);
        let inside = x >= 0.0 && y >= 0.0 && x + w <= f64::from(p.width) && y + h <= f64::from(p.height);
        let mut rgba = if inside && !self.flip && (width, height) == (p.width, p.height) && p.premultiplied == self.premultiply {
            p.rgba
        } else if inside {
            Arc::new(bitmap::rect_pixels(&p, [x, y, w, h], self.flip, self.premultiply)?)
        } else {
            let mut out = vec![0; width as usize * height as usize * 4];
            for row in 0..i64::from(height) {
                for col in 0..i64::from(width) {
                    let (sx, sy) = (x as i64 + col, y as i64 + if self.flip { i64::from(height) - 1 - row } else { row });
                    if sx >= 0 && sy >= 0 && sx < i64::from(p.width) && sy < i64::from(p.height) {
                        let (from, to) = (((sy * i64::from(p.width) + sx) * 4) as usize, ((row * i64::from(width) + col) * 4) as usize);
                        out[to..to + 4].copy_from_slice(&p.rgba[from..from + 4]);
                    }
                }
            }
            match (p.premultiplied, self.premultiply) {
                (false, true) => bitmap::premultiply_rows(&mut out),
                (true, false) => bitmap::unpremultiply_rows(&mut out),
                _ => {}
            }
            Arc::new(out)
        };
        // One side given: the other keeps the proportions.
        let (tw, th) = match self.size {
            (Some(tw), Some(th)) => (tw, th),
            (Some(tw), None) => (tw, (f64::from(height) * f64::from(tw) / f64::from(width)).ceil() as u32),
            (None, Some(th)) => ((f64::from(width) * f64::from(th) / f64::from(height)).ceil() as u32, th),
            (None, None) => (width, height),
        };
        if (tw, th) != (width, height) && tw > 0 && th > 0 {
            let from = image::RgbaImage::from_raw(width, height, Arc::unwrap_or_clone(rgba)).ok_or(("InvalidStateError", "the image has no pixels".to_string()))?;
            let filter = if self.pixelated { image::imageops::FilterType::Nearest } else { image::imageops::FilterType::Triangle };
            rgba = Arc::new(image::imageops::resize(&from, tw, th, filter).into_raw());
            (width, height) = (tw, th);
        }
        Ok(Pixels { width, height, rgba, premultiplied: self.premultiply })
    }
}

/// `createImageBitmap(source, [sx, sy, sw, sh], [options])`. A Blob is decoded on the pool.
pub fn create_bitmap(args: &[Value]) -> Value {
    const CALL: &str = "Failed to execute 'createImageBitmap' on 'Window'";
    let source = args.first().unwrap_or(&Value::Undefined);
    let cut = matches!(args.get(1), Some(Value::Number(_)));
    let options = match args.get(if cut { 5 } else { 1 }) {
        Some(Value::Object(r)) => Some(*r),
        _ => None,
    };
    let word = |name: &str| options.and_then(|r| field(r, name)).map(|v| objects::to_display(&v));
    let side = |name: &str| options.and_then(|r| field(r, name)).map(|v| values::to_number(&v) as u32);
    let mut shape = Shape {
        rect: None,
        size: (side("resizeWidth"), side("resizeHeight")),
        pixelated: word("resizeQuality").as_deref() == Some("pixelated"),
        flip: word("imageOrientation").as_deref() == Some("flipY"),
        premultiply: word("premultiplyAlpha").as_deref() != Some("none"),
    };
    if shape.size.0 == Some(0) || shape.size.1 == Some(0) {
        return rejected("InvalidStateError", &format!("{CALL}: The resize width or height is 0."));
    }
    if cut {
        let n = |i: usize| args.get(i).map_or(0.0, |v| values::to_number(v)).trunc();
        let (x, y, w, h) = (n(1), n(2), n(3), n(4));
        if w == 0.0 || h == 0.0 {
            return rejected("RangeError", &format!("{CALL}: The crop rect {} is 0.", if w == 0.0 { "width" } else { "height" }));
        }
        shape.rect = Some([x.min(x + w), y.min(y + h), w.abs(), h.abs()]);
    }
    if let Value::Object(r) = source
        && let Some(blob) = objects::blob_of(*r)
    {
        let bytes = blob.bytes.to_vec();
        let promise = values::new_promise();
        let Value::Object(p) = promise else { return promise };
        objects::retain(p);
        modules::submit_then(Box::new(move || {
            let made = bitmap::decode(&bytes, false).map_err(|_| ("InvalidStateError", "The source image could not be decoded.".to_string())).and_then(|image| shape.of(image));
            Box::new(move || {
                match made {
                    Ok(pixels) => values::settle(p, false, &objects::new_bitmap(pixels)),
                    Err((name, message)) => values::settle(p, true, &values::new_error(name, &message)),
                };
                objects::release(p);
            })
        }));
        return promise;
    }
    match pixels(source) {
        Some(Some(p)) => match shape.of(p) {
            Ok(p) => resolved(&objects::new_bitmap(p)),
            Err((name, message)) => rejected(name, &message),
        },
        Some(None) => rejected("InvalidStateError", &format!("{CALL}: The image source has no pixels.")),
        None => rejected("TypeError", &format!("{CALL}: The provided value is not of type '(Blob or HTMLCanvasElement or HTMLImageElement or ImageBitmap or ImageData or OffscreenCanvas)'.")),
    }
}

/// The canvas as a file: JPEG when asked (over black, as a canvas without alpha), else PNG. The bytes and their type.
fn encode(p: &Pixels, kind: Option<&Value>, quality: Option<&Value>) -> Option<(Vec<u8>, &'static str)> {
    use image::ImageEncoder;
    let mut rgba = p.rgba.to_vec();
    let jpeg = kind.is_some_and(|k| objects::to_display(k).eq_ignore_ascii_case("image/jpeg"));
    let mut out = Vec::new();
    if jpeg {
        if !p.premultiplied {
            bitmap::premultiply_rows(&mut rgba);
        }
        let rgb: Vec<u8> = rgba.chunks_exact(4).flat_map(|p| [p[0], p[1], p[2]]).collect();
        let quality = match quality {
            Some(Value::Number(q)) if (0.0..=1.0).contains(q) => (q * 100.0).round().max(1.0) as u8,
            _ => 92,
        };
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality).write_image(&rgb, p.width, p.height, image::ExtendedColorType::Rgb8).ok()?;
        return Some((out, "image/jpeg"));
    }
    if p.premultiplied {
        bitmap::unpremultiply_rows(&mut rgba);
    }
    image::codecs::png::PngEncoder::new(&mut out).write_image(&rgba, p.width, p.height, image::ExtendedColorType::Rgba8).ok()?;
    Some((out, "image/png"))
}

/// `canvas.toDataURL(type, quality)`.
pub fn data_url(n: blitz_dom::NodeId, args: &[Value]) -> Value {
    let made = canvas(n).and_then(|p| encode(&p, args.first(), args.get(1)));
    Value::Str(made.map_or_else(|| "data:,".into(), |(bytes, kind)| {
        let text = crate::web::btoa(&bytes.iter().map(|b| u16::from(*b)).collect::<Vec<_>>()).unwrap_or_default();
        format!("data:{kind};base64,{}", String::from_utf16_lossy(&text))
    }))
}

fn blob(p: Option<Pixels>, kind: Option<&Value>, quality: Option<&Value>) -> Value {
    match p.and_then(|p| encode(&p, kind, quality)) {
        Some((bytes, kind)) => objects::new_blob(crate::streams::Blob { bytes: std::rc::Rc::new(bytes), kind: kind.into(), file: None }),
        None => Value::Null,
    }
}

/// `canvas.toBlob(callback, type, quality)`: the callback runs in a later task.
pub fn to_blob(n: blitz_dom::NodeId, args: &[Value]) -> Result<Value, String> {
    let Some(Value::Closure(callback)) = args.first() else { return Err("Failed to execute 'toBlob' on 'HTMLCanvasElement': parameter 1 is not of type 'Function'.".into()) };
    let made = blob(canvas(n), args.get(1), args.get(2));
    crate::timers::add(*callback, 0.0, false, vec![made]);
    Ok(Value::Undefined)
}

/// An OffscreenCanvas's own methods, besides getContext.
pub fn offscreen_call(c: &crate::render_thread::Canvas, name: &str, args: &[Value]) -> Result<Value, String> {
    match name {
        "convertToBlob" => {
            let option = |name: &str| match args.first() {
                Some(Value::Object(r)) => field(*r, name),
                _ => None,
            };
            Ok(resolved(&blob(offscreen(c), option("type").as_ref(), option("quality").as_ref())))
        }
        "transferToImageBitmap" => {
            let Some(p) = offscreen(c) else { return Err(crate::abi::throw(values::new_error("InvalidStateError", "Failed to execute 'transferToImageBitmap' on 'OffscreenCanvas': the canvas has no pixels."))) };
            dom::canvas2d::restart(blitz_dom::NodeId::from_u64(c.id.get()), None);
            Ok(objects::new_bitmap(p))
        }
        _ => Err(format!("OffscreenCanvas.{name} is not a function")),
    }
}
