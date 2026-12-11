//! Web Animations for the page: `element.animate(keyframes, options)` and its Animation (`play`, `pause`, `finish`,
//! `cancel`, `reverse`, `currentTime`, `startTime`, `playbackRate`, `playState`, `pending`, the `ready` and `finished`
//! promises, `finish` and `cancel` events), its KeyframeEffect (`target`, `getKeyframes`, `getTiming`,
//! `getComputedTiming`), and `getAnimations()` on an element and on the document, which list the CSS transitions and
//! animations Stylo runs (CSSTransition, CSSAnimation) before the script's own, in Web Animations' composite order.
//!
//! The timing model is Web Animations Level 1's, on the document timeline: the window's frame clock (timers.rs
//! `frame_clock_ms`), sampled once a frame. A play or pause waits for the next frame (`pending`), where the frame's
//! "update animations and send events" step ([`update`], before the frame callbacks) starts or holds it, resolves
//! `ready`, notices finished animations (their `finished` resolves), and dispatches the events queued since.
//!
//! A script animation's values are interpolated here and handed to Stylo at the animation origin (blitz-dom
//! `set_script_animation_style`), so they are the element's computed style, never its `style` attribute. Values
//! interpolate number by number when both keyframes have the same shape (`10px 0 0` and `30px 4px 0`; a unitless zero
//! takes the other's unit; differing units go through `calc()`), `none` stands for the identity of a transform, a
//! translation, a scale or a rotation, colors written as hex or `rgb()` interpolate in premultiplied sRGB, and keyword
//! pairs swap at the midpoint. Other pairs refuse when an animation is made with them.
use super::*;
use std::cell::Cell;
use std::collections::BTreeMap;

/// What an Aux::Anim object is.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Handle {
    /// An Animation (script) or a CSSTransition / CSSAnimation, by id.
    Animation(u64),
    /// The animation's KeyframeEffect.
    Effect(u64),
    /// `document.timeline`.
    Timeline,
}

#[derive(Clone, Debug)]
enum Easing {
    Linear,
    Bezier(f64, f64, f64, f64),
    /// Steps and where they jump: (jumps at start, jumps at end).
    Steps(u32, bool, bool),
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Fill {
    None,
    Forwards,
    Backwards,
    Both,
    Auto,
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Direction {
    Normal,
    Reverse,
    Alternate,
    AlternateReverse,
}

#[derive(Clone, Debug)]
struct Timing {
    delay: f64,
    end_delay: f64,
    fill: Fill,
    iteration_start: f64,
    iterations: f64,
    /// Milliseconds; None is "auto" (0).
    duration: Option<f64>,
    direction: Direction,
    easing: Easing,
    easing_text: String,
}

impl Default for Timing {
    fn default() -> Self {
        Timing { delay: 0.0, end_delay: 0.0, fill: Fill::Auto, iteration_start: 0.0, iterations: 1.0, duration: None, direction: Direction::Normal, easing: Easing::Linear, easing_text: "linear".into() }
    }
}

/// One keyframe: its specified offset, computed offset, easing to the next, composite, and (CSS name, JS name, value).
#[derive(Clone, Debug)]
struct Frame {
    offset: Option<f64>,
    computed: f64,
    easing: Easing,
    easing_text: String,
    props: Vec<(String, String, String)>,
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Pending {
    Play,
    Pause,
}

enum Source {
    Script { target: Option<NodeId>, frames: Vec<Frame>, timing: Timing },
    /// A CSS transition (`name` its property) or animation (`name` its animation-name) Stylo runs on `node`; `start` its
    /// start (seconds on the animation clock) tells it from a later one of the same name.
    Css { node: NodeId, transition: bool, name: String, start: f64 },
}

struct Anim {
    source: Source,
    id_text: String,
    start: Option<f64>,
    hold: Option<f64>,
    rate: f64,
    pending: Option<Pending>,
    ready: u64,
    finished: u64,
    finished_settled: bool,
    previous: Option<f64>,
    /// A CSS one's state when last seen: its finish noticed once.
    css_done: bool,
}

thread_local! {
    static ANIMS: RefCell<BTreeMap<u64, Anim>> = const { RefCell::new(BTreeMap::new()) };
    static NEXT: Cell<u64> = const { Cell::new(1) };
    /// Events waiting for the next frame's dispatch: the animation, the type, its currentTime and timelineTime.
    static QUEUED: RefCell<Vec<(u64, &'static str, Option<f64>, Option<f64>)>> = const { RefCell::new(Vec::new()) };
    /// The script animations' values last handed to each element.
    static APPLIED: RefCell<HashMap<NodeId, Vec<(String, String)>>> = RefCell::new(HashMap::new());
}

fn now() -> f64 {
    crate::timers::frame_clock_ms()
}

/// A promise the animation holds (one count of its own, dropped by [`drop_promise`] when it is replaced).
fn new_promise() -> u64 {
    let Value::Object(r) = crate::values::new_promise() else { unreachable!() };
    objects::retain(r);
    r
}

fn drop_promise(r: u64) {
    objects::release(r);
}

fn abort_error() -> Value {
    crate::values::new_error("AbortError", "The user aborted a request.")
}

pub fn animation_value(id: u64) -> Value {
    objects::aux_value(Aux::Anim(Handle::Animation(id)))
}

fn with_anim<R>(id: u64, f: impl FnOnce(&mut Anim) -> R) -> Option<R> {
    ANIMS.with(|a| a.borrow_mut().get_mut(&id).map(f))
}

// ---- parsing ---------------------------------------------------------------------------------------------------------

fn parse_easing(text: &str) -> Option<Easing> {
    let t = text.trim();
    Some(match t {
        "linear" => Easing::Linear,
        "ease" => Easing::Bezier(0.25, 0.1, 0.25, 1.0),
        "ease-in" => Easing::Bezier(0.42, 0.0, 1.0, 1.0),
        "ease-out" => Easing::Bezier(0.0, 0.0, 0.58, 1.0),
        "ease-in-out" => Easing::Bezier(0.42, 0.0, 0.58, 1.0),
        "step-start" => Easing::Steps(1, true, false),
        "step-end" => Easing::Steps(1, false, true),
        _ => {
            let (name, rest) = t.split_once('(')?;
            let inner = rest.strip_suffix(')')?;
            let parts: Vec<&str> = inner.split(',').map(str::trim).collect();
            match name.trim() {
                "cubic-bezier" if parts.len() == 4 => {
                    let n: Vec<f64> = parts.iter().map(|p| p.parse::<f64>()).collect::<Result<_, _>>().ok()?;
                    if !(0.0..=1.0).contains(&n[0]) || !(0.0..=1.0).contains(&n[2]) {
                        return None;
                    }
                    Easing::Bezier(n[0], n[1], n[2], n[3])
                }
                "steps" if !parts.is_empty() && parts.len() <= 2 => {
                    let count: u32 = parts[0].parse().ok()?;
                    let (start, end) = match parts.get(1).copied().unwrap_or("end") {
                        "jump-start" | "start" => (true, false),
                        "jump-end" | "end" => (false, true),
                        "jump-none" => (false, false),
                        "jump-both" => (true, true),
                        _ => return None,
                    };
                    if count == 0 || (!start && !end && count < 2) {
                        return None;
                    }
                    Easing::Steps(count, start, end)
                }
                _ => return None,
            }
        }
    })
}

/// An easing's output at `x` (`before`: the effect is in its before phase, for a step that jumps at the start).
fn ease(e: &Easing, x: f64, before: bool) -> f64 {
    match *e {
        Easing::Linear => x,
        Easing::Bezier(x1, y1, x2, y2) => {
            if x <= 0.0 {
                return if x1 > 0.0 { y1 / x1 * x } else if y1 == 0.0 && x2 > 0.0 { y2 / x2 * x } else { 0.0 };
            }
            if x >= 1.0 {
                return if x2 < 1.0 { 1.0 + (y2 - 1.0) / (x2 - 1.0) * (x - 1.0) } else if x2 == 1.0 && x1 < 1.0 { 1.0 + (y1 - 1.0) / (x1 - 1.0) * (x - 1.0) } else { 1.0 };
            }
            let bez = |a: f64, b: f64, t: f64| 3.0 * a * t * (1.0 - t) * (1.0 - t) + 3.0 * b * t * t * (1.0 - t) + t * t * t;
            let (mut lo, mut hi, mut t) = (0.0, 1.0, x);
            for _ in 0..8 {
                let err = bez(x1, x2, t) - x;
                if err.abs() < 1e-7 {
                    return bez(y1, y2, t);
                }
                let d = 3.0 * x1 * (1.0 - t) * (1.0 - t) + 6.0 * (x2 - x1) * t * (1.0 - t) + 3.0 * (1.0 - x2) * t * t;
                if d.abs() < 1e-6 {
                    break;
                }
                t -= err / d;
            }
            t = x;
            for _ in 0..60 {
                let v = bez(x1, x2, t);
                if (v - x).abs() < 1e-7 {
                    break;
                }
                if v < x { lo = t } else { hi = t }
                t = (lo + hi) / 2.0;
            }
            bez(y1, y2, t)
        }
        Easing::Steps(n, start, end) => {
            let n = f64::from(n);
            let mut step = (x * n).floor();
            if start {
                step += 1.0;
            }
            if before && (x * n).fract() == 0.0 && start {
                step -= 1.0;
            }
            if x >= 0.0 && step < 0.0 {
                step = 0.0;
            }
            let jumps = n + if start { 1.0 } else { 0.0 } + if end { 1.0 } else { 0.0 } - 1.0;
            if x <= 1.0 && step > jumps {
                step = jumps;
            }
            step / jumps
        }
    }
}

fn num_of(v: &Value) -> Option<f64> {
    match v {
        Value::Number(x) => Some(*x),
        Value::Str(s) => s.trim().parse().ok(),
        Value::Bool(b) => Some(f64::from(u8::from(*b))),
        _ => None,
    }
}

/// The CSS name of a keyframe member (`minHeight` is `min-height`, `cssFloat` is `float`).
fn css_name(js: &str) -> String {
    match js {
        "cssFloat" => return "float".into(),
        "cssOffset" => return "offset".into(),
        _ => {}
    }
    if js.starts_with("--") {
        return js.to_string();
    }
    let mut out = String::new();
    for c in js.chars() {
        if c.is_ascii_uppercase() {
            out.push('-');
            out.push(c.to_ascii_lowercase());
        } else {
            out.push(c);
        }
    }
    out
}

/// A list's items (an array, or anything with a length).
fn items(v: &Value) -> Option<Vec<Value>> {
    let Value::Object(r) = v else { return None };
    if !crate::values::is_array(*r) {
        return None;
    }
    let len = num_of(&objects::get(*r, "length").ok()?)? as usize;
    Some((0..len).map(|i| objects::get(*r, &i.to_string()).unwrap_or(Value::Undefined)).collect())
}

const SPECIAL: &[&str] = &["offset", "easing", "composite"];

fn composite_ok(v: Option<Value>, at: &str) -> Result<(), String> {
    match v.as_ref().map(objects::to_display).as_deref() {
        None | Some("replace" | "auto") | Some("undefined") => Ok(()),
        Some(other) => Err(format!("scriptc: the composite operation '{other}' ({at}) is not supported natively yet")),
    }
}

/// Process a keyframes argument (Web Animations' "process a keyframes argument"): a list of keyframe objects, or an
/// object of property lists; the offsets computed.
fn parse_keyframes(arg: Option<&Value>, at: &str) -> Result<Vec<Frame>, String> {
    let mut frames: Vec<Frame> = Vec::new();
    let easing_of = |v: Option<Value>| -> Result<(Easing, String), String> {
        let text = v.filter(|v| !matches!(v, Value::Undefined)).map(|v| objects::to_display(&v)).unwrap_or_else(|| "linear".into());
        let e = parse_easing(&text).ok_or_else(|| format!("Failed to execute '{at}': '{text}' is not a valid value for easing"))?;
        Ok((e, text.trim().to_string()))
    };
    match arg {
        None | Some(Value::Undefined | Value::Null) => return Ok(Vec::new()),
        Some(v) if items(v).is_some() => {
            for item in items(v).unwrap() {
                let Value::Object(r) = item else { return Err(format!("Failed to execute '{at}': Keyframes must be objects.")) };
                let offset = match objects::get(r, "offset").ok() {
                    None | Some(Value::Undefined | Value::Null) => None,
                    Some(o) => Some(num_of(&o).filter(|x| x.is_finite()).ok_or_else(|| format!("Failed to execute '{at}': Non numeric offset provided"))?),
                };
                let (easing, easing_text) = easing_of(objects::get(r, "easing").ok())?;
                composite_ok(objects::get(r, "composite").ok(), at)?;
                let mut props = Vec::new();
                let mut keys = objects::own_keys(r);
                keys.sort();
                for key in keys.into_iter().filter(|k| !SPECIAL.contains(&k.as_str())) {
                    let value = objects::get(r, &key).unwrap_or(Value::Undefined);
                    props.push((css_name(&key), key, objects::to_display(&value)));
                }
                frames.push(Frame { offset, computed: 0.0, easing, easing_text, props });
            }
        }
        Some(Value::Object(r)) => {
            let mut keys = objects::own_keys(*r);
            keys.sort();
            // (offset slot, property, value) per property's list, merged by offset below.
            let mut by_offset: Vec<(f64, Vec<(String, String, String)>)> = Vec::new();
            for key in keys.iter().filter(|k| !SPECIAL.contains(&k.as_str())) {
                let value = objects::get(*r, key).unwrap_or(Value::Undefined);
                let list = items(&value).unwrap_or_else(|| vec![value]);
                let n = list.len();
                for (i, v) in list.into_iter().enumerate() {
                    let offset = if n == 1 { 1.0 } else { i as f64 / (n - 1) as f64 };
                    let entry = (css_name(key), key.clone(), objects::to_display(&v));
                    match by_offset.iter_mut().find(|(o, _)| (*o - offset).abs() < 1e-12) {
                        Some((_, props)) => props.push(entry),
                        None => by_offset.push((offset, vec![entry])),
                    }
                }
            }
            by_offset.sort_by(|a, b| a.0.total_cmp(&b.0));
            let easings: Vec<Value> = match objects::get(*r, "easing").ok() {
                Some(v) if items(&v).is_some() => items(&v).unwrap(),
                Some(Value::Undefined) | None => Vec::new(),
                Some(v) => vec![v],
            };
            let offsets: Vec<Value> = match objects::get(*r, "offset").ok() {
                Some(v) if items(&v).is_some() => items(&v).unwrap(),
                Some(Value::Undefined) | None => Vec::new(),
                Some(v) => vec![v],
            };
            composite_ok(objects::get(*r, "composite").ok(), at)?;
            for (i, (o, props)) in by_offset.into_iter().enumerate() {
                let (easing, easing_text) = if easings.is_empty() { easing_of(None)? } else { easing_of(Some(easings[i % easings.len()].clone()))? };
                let offset = offsets.get(i).and_then(num_of);
                let _ = o;
                frames.push(Frame { offset, computed: o, easing, easing_text, props });
            }
            // A property list's own spacing is its computed offset; given offsets replace it.
            for f in frames.iter_mut() {
                if let Some(o) = f.offset {
                    f.computed = o;
                }
            }
            check_offsets(&frames, at)?;
            return Ok(frames);
        }
        Some(_) => return Err(format!("Failed to execute '{at}': parameter 1 is not of type 'object'.")),
    }
    check_offsets(&frames, at)?;
    // Missing offsets: the first 0, the last 1 (a lone keyframe 1), the others spread between known ones.
    let n = frames.len();
    if n == 0 {
        return Ok(frames);
    }
    let known: Vec<Option<f64>> = frames.iter().enumerate().map(|(i, f)| f.offset.or(if i == n - 1 { Some(1.0) } else if i == 0 { Some(0.0) } else { None })).collect();
    let mut i = 0;
    while i < n {
        if let Some(o) = known[i] {
            frames[i].computed = o;
            i += 1;
            continue;
        }
        let a = i - 1;
        let mut b = i;
        while known[b].is_none() {
            b += 1;
        }
        let (oa, ob) = (known[a].unwrap(), known[b].unwrap());
        for k in i..b {
            frames[k].computed = oa + (ob - oa) * (k - a) as f64 / (b - a) as f64;
        }
        i = b;
    }
    Ok(frames)
}

fn check_offsets(frames: &[Frame], at: &str) -> Result<(), String> {
    let mut last = f64::NEG_INFINITY;
    for f in frames {
        if let Some(o) = f.offset {
            if !(0.0..=1.0).contains(&o) {
                return Err(format!("Failed to execute '{at}': Offsets must be null or in the range [0,1]."));
            }
            if o < last {
                return Err(format!("Failed to execute '{at}': Offsets must be monotonically non-decreasing."));
            }
            last = o;
        }
    }
    Ok(())
}

/// Each keyframe value as its declaration serializes it (`0px 0px` for `translate` is `0px`), as `getKeyframes()`
/// reports it; a property the document does not know, or a value that does not parse, is left out, as a browser leaves
/// it out.
fn normalize(frames: &mut [Frame]) {
    with_quiet(|d| {
        for f in frames.iter_mut() {
            f.props.retain_mut(|(css, _, value)| match d.doc.serialize_declaration(css, value) {
                Some(text) => {
                    *value = text;
                    true
                }
                None => false,
            });
        }
    });
}

/// The options of `animate` (a duration, or an EffectTiming dictionary with `id`).
fn parse_timing(arg: Option<&Value>, at: &str) -> Result<(Timing, String), String> {
    let mut t = Timing::default();
    let mut id = String::new();
    match arg {
        None | Some(Value::Undefined) => {}
        Some(Value::Number(d)) => t.duration = Some(check_duration(*d, at)?),
        Some(Value::Object(r)) => {
            let r = *r;
            let get = |k: &str| objects::get(r, k).ok().filter(|v| !matches!(v, Value::Undefined));
            if let Some(v) = get("id") {
                id = objects::to_display(&v);
            }
            composite_ok(get("composite"), at)?;
            if let Some(v) = get("duration") {
                match v {
                    Value::Str(s) if s == "auto" => {}
                    Value::Str(s) => return Err(format!("Failed to execute '{at}': The provided duration ('{s}') is not a number or 'auto'.")),
                    v => t.duration = Some(check_duration(num_of(&v).unwrap_or(f64::NAN), at)?),
                }
            }
            if let Some(v) = get("delay") {
                t.delay = num_of(&v).filter(|x| x.is_finite()).ok_or_else(|| format!("Failed to execute '{at}': The provided double value is non-finite."))?;
            }
            if let Some(v) = get("endDelay") {
                t.end_delay = num_of(&v).filter(|x| x.is_finite()).ok_or_else(|| format!("Failed to execute '{at}': The provided double value is non-finite."))?;
            }
            if let Some(v) = get("iterations") {
                let n = num_of(&v).unwrap_or(f64::NAN);
                if n.is_nan() || n < 0.0 {
                    return Err(format!("Failed to execute '{at}': iterations must be non-negative."));
                }
                t.iterations = n;
            }
            if let Some(v) = get("iterationStart") {
                let n = num_of(&v).unwrap_or(f64::NAN);
                if !n.is_finite() || n < 0.0 {
                    return Err(format!("Failed to execute '{at}': iterationStart must be non-negative."));
                }
                t.iteration_start = n;
            }
            if let Some(v) = get("fill") {
                t.fill = match objects::to_display(&v).as_str() {
                    "none" => Fill::None,
                    "forwards" => Fill::Forwards,
                    "backwards" => Fill::Backwards,
                    "both" => Fill::Both,
                    "auto" => Fill::Auto,
                    other => return Err(format!("Failed to execute '{at}': The provided value '{other}' is not a valid enum value of type FillMode.")),
                };
            }
            if let Some(v) = get("direction") {
                t.direction = match objects::to_display(&v).as_str() {
                    "normal" => Direction::Normal,
                    "reverse" => Direction::Reverse,
                    "alternate" => Direction::Alternate,
                    "alternate-reverse" => Direction::AlternateReverse,
                    other => return Err(format!("Failed to execute '{at}': The provided value '{other}' is not a valid enum value of type PlaybackDirection.")),
                };
            }
            if let Some(v) = get("easing") {
                let text = objects::to_display(&v);
                t.easing = parse_easing(&text).ok_or_else(|| format!("Failed to execute '{at}': '{text}' is not a valid value for easing"))?;
                t.easing_text = text.trim().to_string();
            }
        }
        Some(other) => t.duration = Some(check_duration(num_of(other).unwrap_or(f64::NAN), at)?),
    }
    Ok((t, id))
}

fn check_duration(d: f64, at: &str) -> Result<f64, String> {
    if d.is_nan() || d < 0.0 {
        return Err(format!("Failed to execute '{at}': duration must be non-negative or auto."));
    }
    Ok(d)
}

// ---- values ----------------------------------------------------------------------------------------------------------

#[derive(Clone, Debug, PartialEq)]
enum Token {
    Num(f64, String),
    Text(String),
}

fn tokens(s: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let b = s.trim().as_bytes();
    let mut i = 0;
    let mut text = String::new();
    while i < b.len() {
        let c = b[i] as char;
        let starts_number = c.is_ascii_digit() || (c == '.' && b.get(i + 1).is_some_and(u8::is_ascii_digit))
            || ((c == '-' || c == '+') && b.get(i + 1).is_some_and(|d| d.is_ascii_digit() || *d == b'.'));
        // A number not inside a word (`translate3d`, `#1a2b3c` stay text).
        let in_word = text.chars().last().is_some_and(|p| p.is_ascii_alphanumeric() || p == '#' || p == '_');
        if starts_number && !in_word {
            let start = i;
            i += 1;
            while i < b.len() && ((b[i] as char).is_ascii_digit() || b[i] == b'.' || ((b[i] == b'e' || b[i] == b'E') && b.get(i + 1).is_some_and(|d| d.is_ascii_digit() || *d == b'-' || *d == b'+'))) {
                if b[i] == b'e' || b[i] == b'E' {
                    i += 1;
                }
                i += 1;
            }
            let num: f64 = s.trim()[start..i].parse().unwrap_or(0.0);
            let ustart = i;
            while i < b.len() && ((b[i] as char).is_ascii_alphabetic() || b[i] == b'%') {
                i += 1;
            }
            if !text.is_empty() {
                out.push(Token::Text(std::mem::take(&mut text)));
            }
            out.push(Token::Num(num, s.trim()[ustart..i].to_ascii_lowercase()));
            continue;
        }
        if c.is_whitespace() {
            if !text.ends_with(' ') {
                text.push(' ');
            }
        } else {
            if c == ',' || c == '(' || c == ')' {
                if text.ends_with(' ') {
                    text.pop();
                }
            }
            text.push(c);
        }
        i += 1;
        if (c == ',' || c == '(') && i < b.len() {
            while i < b.len() && (b[i] as char).is_whitespace() {
                i += 1;
            }
        }
    }
    if !text.is_empty() {
        out.push(Token::Text(text));
    }
    out
}

fn fmt_num(x: f64) -> String {
    if x == x.trunc() && x.abs() < 1e15 {
        return format!("{}", x as i64);
    }
    let s = format!("{x:.6}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn untoken(t: &[Token]) -> String {
    let mut out = String::new();
    for tok in t {
        match tok {
            Token::Num(n, u) => {
                out.push_str(&fmt_num(*n));
                out.push_str(u);
            }
            Token::Text(s) => out.push_str(s),
        }
    }
    out
}

/// `none` as the identity of the other value's shape: a transform list's functions with their identity arguments, a
/// translation's zeros, a scale's ones, a rotation's zero angle.
fn identity_like(property: &str, other: &[Token]) -> Option<Vec<Token>> {
    match property {
        "translate" | "rotate" => Some(other.iter().map(|t| match t {
            Token::Num(_, u) => Token::Num(0.0, u.clone()),
            t => t.clone(),
        }).collect()),
        "scale" => Some(other.iter().map(|t| match t {
            Token::Num(_, u) => Token::Num(1.0, u.clone()),
            t => t.clone(),
        }).collect()),
        "transform" => {
            let mut out = Vec::new();
            let mut function = String::new();
            for t in other {
                match t {
                    Token::Text(s) => {
                        if let Some(at) = s.rfind('(') {
                            function = s[..at].trim_start_matches([')', ' ', ',']).to_ascii_lowercase();
                        }
                        out.push(t.clone());
                    }
                    Token::Num(_, u) => {
                        let one = function.starts_with("scale");
                        if function.starts_with("matrix") || function.starts_with("perspective") {
                            return None;
                        }
                        out.push(Token::Num(if one { 1.0 } else { 0.0 }, u.clone()));
                    }
                }
            }
            Some(out)
        }
        _ => None,
    }
}

/// A color written as `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`/`rgba()` (numbers or percentages) or
/// `transparent`: premultiplied-ready (r, g, b, a) in 0..255 and 0..1.
fn parse_color(s: &str) -> Option<[f64; 4]> {
    let s = s.trim().to_ascii_lowercase();
    if s == "transparent" {
        return Some([0.0, 0.0, 0.0, 0.0]);
    }
    if let Some(hex) = s.strip_prefix('#') {
        let d = |c: &str| u8::from_str_radix(c, 16).ok().map(f64::from);
        let twice = |c: char| u8::from_str_radix(&format!("{c}{c}"), 16).ok().map(f64::from);
        let cs: Vec<char> = hex.chars().collect();
        return match cs.len() {
            3 | 4 => Some([twice(cs[0])?, twice(cs[1])?, twice(cs[2])?, if cs.len() == 4 { twice(cs[3])? / 255.0 } else { 1.0 }]),
            6 | 8 => Some([d(&hex[0..2])?, d(&hex[2..4])?, d(&hex[4..6])?, if cs.len() == 8 { d(&hex[6..8])? / 255.0 } else { 1.0 }]),
            _ => None,
        };
    }
    let inner = s.strip_prefix("rgba(").or_else(|| s.strip_prefix("rgb("))?.strip_suffix(')')?;
    let parts: Vec<&str> = inner.split([',', ' ', '/']).filter(|p| !p.is_empty()).collect();
    if parts.len() < 3 || parts.len() > 4 {
        return None;
    }
    let channel = |p: &str| -> Option<f64> {
        if let Some(pc) = p.strip_suffix('%') { pc.parse::<f64>().ok().map(|x| x * 2.55) } else { p.parse().ok() }
    };
    let alpha = match parts.get(3) {
        Some(p) => if let Some(pc) = p.strip_suffix('%') { pc.parse::<f64>().ok()? / 100.0 } else { p.parse().ok()? },
        None => 1.0,
    };
    Some([channel(parts[0])?.clamp(0.0, 255.0), channel(parts[1])?.clamp(0.0, 255.0), channel(parts[2])?.clamp(0.0, 255.0), alpha.clamp(0.0, 1.0)])
}

fn color_text(c: [f64; 4]) -> String {
    let r = |x: f64| x.round().clamp(0.0, 255.0) as u8;
    if c[3] >= 1.0 {
        format!("rgb({}, {}, {})", r(c[0]), r(c[1]), r(c[2]))
    } else {
        format!("rgba({}, {}, {}, {})", r(c[0]), r(c[1]), r(c[2]), fmt_num(c[3]))
    }
}

/// `property`'s value between `a` (0) and `b` (1) at `t`; Err when this host cannot interpolate the pair.
fn interpolate(property: &str, a: &str, b: &str, t: f64) -> Result<String, String> {
    let (ta, tb) = (tokens(a), tokens(b));
    if ta == tb {
        return Ok(a.trim().to_string());
    }
    if let (Some(ca), Some(cb)) = (parse_color(a), parse_color(b)) {
        // Premultiplied sRGB, as CSS Color 4 interpolates legacy colors.
        let alpha = ca[3] + (cb[3] - ca[3]) * t;
        if alpha <= 0.0 {
            return Ok(color_text([0.0, 0.0, 0.0, 0.0]));
        }
        let mut out = [0.0; 4];
        for i in 0..3 {
            out[i] = (ca[i] * ca[3] + (cb[i] * cb[3] - ca[i] * ca[3]) * t) / alpha;
        }
        out[3] = alpha.min(1.0);
        return Ok(color_text(out));
    }
    let none = |v: &[Token]| matches!(v, [Token::Text(s)] if s.trim() == "none");
    let (ta, tb) = match (none(&ta), none(&tb)) {
        (true, false) => (identity_like(property, &tb).ok_or_else(|| refusal(property, a, b))?, tb),
        (false, true) => {
            let id = identity_like(property, &ta).ok_or_else(|| refusal(property, a, b))?;
            (ta, id)
        }
        _ => (ta, tb),
    };
    // A translation's or scale's missing components: `10px` is `10px 0px 0px`, a scale `2` is `2 2 1`.
    let (ta, tb) = (pad(property, ta), pad(property, tb));
    let numbers = |v: &[Token]| v.iter().filter(|t| matches!(t, Token::Num(..))).count();
    if numbers(&ta) == 0 && numbers(&tb) == 0 {
        // Keywords: a discrete step at the midpoint.
        return Ok(if t < 0.5 { a } else { b }.trim().to_string());
    }
    let shape = |v: &[Token]| v.iter().map(|t| match t { Token::Num(..) => "#".to_string(), Token::Text(s) => s.clone() }).collect::<Vec<_>>();
    if shape(&ta) != shape(&tb) {
        return Err(refusal(property, a, b));
    }
    let mut out = Vec::new();
    for (x, y) in ta.iter().zip(tb.iter()) {
        match (x, y) {
            (Token::Num(m, u), Token::Num(n, v)) => {
                if u == v || (u.is_empty() && *m == 0.0) || (v.is_empty() && *n == 0.0) {
                    let unit = if u.is_empty() { v.clone() } else { u.clone() };
                    out.push(Token::Num(m + (n - m) * t, unit));
                } else {
                    out.push(Token::Text(format!("calc({} * {}{} + {} * {}{})", fmt_num(1.0 - t), fmt_num(*m), u, fmt_num(t), fmt_num(*n), v)));
                }
            }
            (x, _) => out.push(x.clone()),
        }
    }
    Ok(untoken(&out))
}

fn pad(property: &str, v: Vec<Token>) -> Vec<Token> {
    if !matches!(property, "translate" | "scale") || !v.iter().all(|t| matches!(t, Token::Num(..)) || matches!(t, Token::Text(s) if s == " ")) {
        return v;
    }
    let mut nums: Vec<(f64, String)> = v.into_iter().filter_map(|t| if let Token::Num(n, u) = t { Some((n, u)) } else { None }).collect();
    if property == "translate" {
        while nums.len() < 3 {
            nums.push((0.0, "px".into()));
        }
    } else {
        if nums.len() == 1 {
            nums.push(nums[0].clone());
        }
        if nums.len() == 2 {
            nums.push((1.0, String::new()));
        }
    }
    let mut out = Vec::new();
    for (i, (n, u)) in nums.into_iter().enumerate() {
        if i > 0 {
            out.push(Token::Text(" ".into()));
        }
        out.push(Token::Num(n, u));
    }
    out
}

fn refusal(property: &str, a: &str, b: &str) -> String {
    format!("scriptc: animating '{property}' from '{a}' to '{b}' is not supported natively yet (both keyframes need the same shape of numbers)")
}

// ---- the timing model ------------------------------------------------------------------------------------------------

fn active_duration(t: &Timing) -> f64 {
    let d = t.duration.unwrap_or(0.0);
    if d == 0.0 || t.iterations == 0.0 { 0.0 } else { d * t.iterations }
}

fn end_time_of(t: &Timing) -> f64 {
    (t.delay + active_duration(t) + t.end_delay).max(0.0)
}

impl Anim {
    fn end(&self) -> f64 {
        match &self.source {
            Source::Script { timing, .. } => end_time_of(timing),
            Source::Css { .. } => f64::INFINITY,
        }
    }

    fn current(&self, now: f64) -> Option<f64> {
        if let Some(h) = self.hold {
            return Some(h);
        }
        Some((now - self.start?) * self.rate)
    }

    fn play_state(&self, now: f64) -> &'static str {
        let current = self.current(now);
        if current.is_none() && self.start.is_none() && self.pending.is_none() {
            return "idle";
        }
        if self.pending == Some(Pending::Pause) || (self.start.is_none() && self.pending != Some(Pending::Play)) {
            return "paused";
        }
        if let Some(c) = current {
            let end = self.end();
            if (self.rate > 0.0 && c >= end) || (self.rate < 0.0 && c <= 0.0) {
                return "finished";
            }
        }
        "running"
    }
}

/// The effect's state at local time `local` (Web Animations' "calculating the transformed progress"): the
/// (phase, active time, transformed progress, current iteration) it computes, or None outside its active interval with
/// no fill there.
struct Computed {
    phase: &'static str,
    progress: Option<f64>,
    iteration: Option<f64>,
}

fn compute(t: &Timing, local: Option<f64>, rate: f64) -> Computed {
    let Some(local) = local else { return Computed { phase: "idle", progress: None, iteration: None } };
    let active = active_duration(t);
    let end = end_time_of(t);
    let before_boundary = t.delay.min(end).max(0.0);
    let after_boundary = (t.delay + active).min(end).max(0.0);
    let backwards = rate < 0.0;
    let phase = if local < before_boundary || (backwards && local == before_boundary) {
        "before"
    } else if local > after_boundary || (!backwards && local == after_boundary) {
        "after"
    } else {
        "active"
    };
    let fill = if t.fill == Fill::Auto { Fill::None } else { t.fill };
    let active_time = match phase {
        "before" if matches!(fill, Fill::Backwards | Fill::Both) => Some((local - t.delay).max(0.0)),
        "active" => Some(local - t.delay),
        "after" if matches!(fill, Fill::Forwards | Fill::Both) => Some((local - t.delay).min(active).max(0.0)),
        _ => None,
    };
    let Some(active_time) = active_time else { return Computed { phase, progress: None, iteration: None } };
    let duration = t.duration.unwrap_or(0.0);
    let overall = if duration == 0.0 { if phase == "before" { 0.0 } else { t.iterations } } else { active_time / duration } + t.iteration_start;
    let mut simple = if overall.is_infinite() { t.iteration_start % 1.0 } else { overall % 1.0 };
    if simple == 0.0 && (phase == "active" || phase == "after") && active_time == active && t.iterations != 0.0 {
        simple = 1.0;
    }
    let iteration = if phase == "after" && t.iterations.is_infinite() { f64::INFINITY } else if simple == 1.0 { overall.floor() - 1.0 } else { overall.floor() };
    let forwards = match t.direction {
        Direction::Normal => true,
        Direction::Reverse => false,
        Direction::Alternate => iteration % 2.0 == 0.0 || iteration.is_infinite(),
        Direction::AlternateReverse => !(iteration % 2.0 == 0.0 || iteration.is_infinite()),
    };
    let directed = if forwards { simple } else { 1.0 - simple };
    let before_flag = phase == "before" || (phase == "active" && false);
    Computed { phase, progress: Some(ease(&t.easing, directed, before_flag)), iteration: Some(iteration) }
}

/// The value each animated property of `frames` has at iteration progress `p`.
fn frame_values(frames: &[Frame], p: f64, target: Option<NodeId>) -> Vec<(String, String)> {
    let mut names: Vec<&str> = Vec::new();
    for f in frames {
        for (css, _, _) in &f.props {
            if !names.contains(&css.as_str()) {
                names.push(css);
            }
        }
    }
    let mut out = Vec::new();
    for name in names {
        // The keyframes that set it, with implicit ones at 0 and 1 from the underlying value.
        let mut ks: Vec<(f64, Easing, String)> = frames
            .iter()
            .filter_map(|f| f.props.iter().find(|(c, _, _)| c == name).map(|(_, _, v)| (f.computed, f.easing.clone(), v.clone())))
            .collect();
        let underlying = || target.map(|n| resolved_style(n, name)).unwrap_or_default();
        if ks.first().is_none_or(|k| k.0 != 0.0) {
            ks.insert(0, (0.0, Easing::Linear, underlying()));
        }
        if ks.last().is_none_or(|k| k.0 != 1.0) {
            ks.push((1.0, Easing::Linear, underlying()));
        }
        let value = if p < 0.0 && ks.iter().filter(|k| k.0 == 0.0).count() > 1 {
            ks[0].2.clone()
        } else if p >= 1.0 && ks.iter().filter(|k| k.0 == 1.0).count() > 1 {
            ks.last().unwrap().2.clone()
        } else {
            let mut start = if p < 0.0 { 0 } else { ks.iter().rposition(|k| k.0 <= p).unwrap_or(0) };
            if start + 1 >= ks.len() {
                start = ks.len() - 2;
            }
            let (a, b) = (&ks[start], &ks[start + 1]);
            let span = b.0 - a.0;
            let local = if span == 0.0 { 0.0 } else { (p - a.0) / span };
            interpolate(name, &a.2, &b.2, ease(&a.1, local, false)).unwrap_or_else(|_| if local < 0.5 { a.2.clone() } else { b.2.clone() })
        };
        out.push((name.to_string(), value));
    }
    out
}

/// Checks every pair of adjacent keyframes for a property now, so an animation this host cannot run refuses when made.
fn check_frames(frames: &[Frame]) -> Result<(), String> {
    let mut seen: HashMap<&str, &str> = HashMap::new();
    for f in frames {
        for (css, _, v) in &f.props {
            if let Some(prev) = seen.get(css.as_str()) {
                interpolate(css, prev, v, 0.5)?;
            }
            seen.insert(css, v);
        }
    }
    Ok(())
}

// ---- the animation algorithms ----------------------------------------------------------------------------------------

fn new_anim(source: Source, id_text: String) -> u64 {
    let id = NEXT.with(|n| {
        let id = n.get();
        n.set(id + 1);
        id
    });
    let ready = new_promise();
    let finished = new_promise();
    ANIMS.with(|a| a.borrow_mut().insert(id, Anim { source, id_text, start: None, hold: None, rate: 1.0, pending: None, ready, finished, finished_settled: false, previous: None, css_done: false }));
    // The ready promise of an idle animation is resolved with it.
    crate::values::settle(ready, false, &animation_value(id));
    id
}

/// Web Animations' "update an animation's finished state".
fn update_finished(id: u64, did_seek: bool, sync: bool) {
    let t = now();
    let finish = with_anim(id, |a| {
        let end = a.end();
        let unconstrained = if did_seek { a.current(t) } else { a.start.map(|s| (t - s) * a.rate) };
        if let (Some(c), Some(_)) = (unconstrained, a.start) {
            if a.pending.is_none() {
                if a.rate > 0.0 && c >= end {
                    a.hold = Some(if did_seek { c } else { a.previous.map_or(end, |p| p.max(end)) });
                } else if a.rate < 0.0 && c <= 0.0 {
                    a.hold = Some(if did_seek { c } else { a.previous.map_or(0.0, |p| p.min(0.0)) });
                } else if a.rate != 0.0 && did_seek && let Some(h) = a.hold {
                    a.start = Some(t - h / a.rate);
                    a.hold = None;
                }
            }
        }
        a.previous = a.current(t);
        let finished = a.play_state(t) == "finished";
        if finished && !a.finished_settled {
            a.finished_settled = true;
            return Some(a.finished);
        }
        if !finished && a.finished_settled {
            drop_promise(std::mem::replace(&mut a.finished, new_promise()));
            a.finished_settled = false;
        }
        None
    })
    .flatten();
    let _ = sync;
    if let Some(promise) = finish {
        crate::values::settle(promise, false, &animation_value(id));
        let current = with_anim(id, |a| a.current(t)).flatten();
        queue_event(id, "finish", current, Some(t));
    }
}

/// An AnimationPlaybackEvent for the next frame's dispatch, when the animation has a listener for it now (a browser
/// queues none otherwise: a listener added after a finish hears nothing of it).
fn queue_event(id: u64, kind: &'static str, current: Option<f64>, timeline: Option<f64>) {
    if with_quiet(|d| d.listeners.iter().any(|l| l.target == Target::Animation(id) && l.kind == kind)) {
        QUEUED.with(|q| q.borrow_mut().push((id, kind, current, timeline)));
    }
}

fn reset_pending(id: u64) {
    let rejected = with_anim(id, |a| {
        a.pending?;
        a.pending = None;
        let old = a.ready;
        a.ready = new_promise();
        Some(old)
    })
    .flatten();
    if let Some(old) = rejected {
        crate::values::settle(old, true, &abort_error());
        drop_promise(old);
        let ready = with_anim(id, |a| a.ready).unwrap();
        crate::values::settle(ready, false, &animation_value(id));
    }
}

fn play(id: u64) -> Result<(), String> {
    let t = now();
    let new_ready = with_anim(id, |a| -> Result<bool, String> {
        let aborted_pause = a.pending == Some(Pending::Pause);
        let mut has_pending_ready = false;
        let current = a.current(t);
        let end = a.end();
        let mut seek = None;
        if a.rate >= 0.0 && current.is_none_or(|c| c < 0.0 || c >= end) {
            seek = Some(0.0);
        } else if a.rate < 0.0 && current.is_none_or(|c| c <= 0.0 || c > end) {
            if end.is_infinite() {
                return Err(dom_exception("InvalidStateError", "Failed to execute 'play' on 'Animation': Cannot play reversed Animation with infinite target effect end."));
            }
            seek = Some(end);
        }
        if seek.is_none() && a.start.is_none() && current.is_none() {
            seek = Some(0.0);
        }
        if let Some(s) = seek {
            a.hold = Some(s);
        }
        if a.hold.is_some() {
            a.start = None;
        }
        if a.pending.is_some() {
            a.pending = None;
            has_pending_ready = true;
        }
        if a.hold.is_none() && seek.is_none() && !aborted_pause {
            return Ok(false);
        }
        a.pending = Some(Pending::Play);
        Ok(!has_pending_ready)
    })
    .ok_or("a released animation")??;
    if new_ready {
        let old = with_anim(id, |a| std::mem::replace(&mut a.ready, new_promise()));
        old.map(drop_promise);
    }
    update_finished(id, false, false);
    Ok(())
}

fn pause(id: u64) -> Result<(), String> {
    let t = now();
    let new_ready = with_anim(id, |a| -> Result<Option<bool>, String> {
        if a.pending == Some(Pending::Pause) || a.play_state(t) == "paused" {
            return Ok(None);
        }
        let mut seek = None;
        if a.current(t).is_none() {
            if a.rate >= 0.0 {
                seek = Some(0.0);
            } else {
                if a.end().is_infinite() {
                    return Err(dom_exception("InvalidStateError", "Failed to execute 'pause' on 'Animation': Cannot pause, Animation has infinite target effect end."));
                }
                seek = Some(a.end());
            }
        }
        if let Some(s) = seek {
            a.hold = Some(s);
        }
        let mut has_pending_ready = false;
        if a.pending == Some(Pending::Play) {
            has_pending_ready = true;
        }
        a.pending = Some(Pending::Pause);
        Ok(Some(!has_pending_ready))
    })
    .ok_or("a released animation")??;
    if new_ready == Some(true) {
        let old = with_anim(id, |a| std::mem::replace(&mut a.ready, new_promise()));
        old.map(drop_promise);
    }
    if new_ready.is_some() {
        update_finished(id, false, false);
    }
    Ok(())
}

fn cancel(id: u64) {
    let t = now();
    if with_anim(id, |a| a.play_state(t)) == Some("idle") {
        return;
    }
    reset_pending(id);
    let (old, settled) = with_anim(id, |a| {
        let old = std::mem::replace(&mut a.finished, new_promise());
        let settled = std::mem::replace(&mut a.finished_settled, false);
        a.hold = None;
        a.start = None;
        a.previous = None;
        (old, settled)
    })
    .unwrap();
    if !settled {
        crate::values::settle(old, true, &abort_error());
    }
    drop_promise(old);
    queue_event(id, "cancel", None, Some(t));
}

fn finish(id: u64) -> Result<(), String> {
    let t = now();
    let resolve = with_anim(id, |a| -> Result<Option<u64>, String> {
        let end = a.end();
        if a.rate == 0.0 {
            return Err(dom_exception("InvalidStateError", "Failed to execute 'finish' on 'Animation': Cannot finish Animation with a playbackRate of 0."));
        }
        if a.rate > 0.0 && end.is_infinite() {
            return Err(dom_exception("InvalidStateError", "Failed to execute 'finish' on 'Animation': Cannot finish Animation with an infinite target effect end."));
        }
        let limit = if a.rate > 0.0 { end } else { 0.0 };
        set_current_silently(a, Some(limit), t)?;
        if a.start.is_none() {
            a.start = Some(t - limit / a.rate);
        }
        let mut resolve = None;
        if a.pending == Some(Pending::Pause) && a.start.is_some() {
            a.hold = None;
            a.pending = None;
            resolve = Some(a.ready);
        }
        if a.pending == Some(Pending::Play) && a.start.is_some() {
            a.pending = None;
            resolve = Some(a.ready);
        }
        Ok(resolve)
    })
    .ok_or("a released animation")??;
    if let Some(r) = resolve {
        crate::values::settle(r, false, &animation_value(id));
    }
    update_finished(id, true, true);
    Ok(())
}

fn set_current_silently(a: &mut Anim, seek: Option<f64>, t: f64) -> Result<(), String> {
    let Some(seek) = seek else {
        if a.current(t).is_some() {
            return Err("Failed to set the 'currentTime' property on 'Animation': currentTime may not be changed from resolved to unresolved".into());
        }
        return Ok(());
    };
    if a.hold.is_some() || a.start.is_none() || a.rate == 0.0 {
        a.hold = Some(seek);
    } else {
        a.start = Some(t - seek / a.rate);
    }
    a.previous = None;
    Ok(())
}

fn set_current(id: u64, seek: Option<f64>) -> Result<(), String> {
    let t = now();
    let resolve = with_anim(id, |a| -> Result<Option<u64>, String> {
        set_current_silently(a, seek, t)?;
        if a.pending == Some(Pending::Pause) {
            a.hold = seek;
            a.start = None;
            a.pending = None;
            return Ok(Some(a.ready));
        }
        Ok(None)
    })
    .ok_or("a released animation")??;
    if let Some(r) = resolve {
        crate::values::settle(r, false, &animation_value(id));
    }
    update_finished(id, true, false);
    Ok(())
}

fn set_start(id: u64, start: Option<f64>) {
    let t = now();
    let resolve = with_anim(id, |a| {
        let previous = a.current(t);
        a.start = start;
        if start.is_some() {
            if a.rate != 0.0 {
                a.hold = None;
            }
        } else {
            a.hold = previous;
        }
        if a.pending.is_some() {
            a.pending = None;
            return Some(a.ready);
        }
        None
    })
    .flatten();
    if let Some(r) = resolve {
        crate::values::settle(r, false, &animation_value(id));
    }
    update_finished(id, true, false);
}

fn set_rate(id: u64, rate: f64) {
    let t = now();
    with_anim(id, |a| {
        let previous = a.current(t);
        a.rate = rate;
        if let Some(p) = previous {
            let _ = set_current_silently(a, Some(p), t);
        }
    });
    update_finished(id, true, false);
}

// ---- the frame's update ----------------------------------------------------------------------------------------------

/// The frame's "update animations and send events" (HTML's rendering update, before the frame callbacks): pending
/// plays and pauses take effect at the frame's time, finished animations resolve `finished`, the effects' values go to
/// the document, the microtasks run, then the queued events are dispatched.
pub fn update() {
    if ANIMS.with(|a| a.borrow().is_empty()) && QUEUED.with(|q| q.borrow().is_empty()) {
        return;
    }
    let t = now();
    let ids: Vec<u64> = ANIMS.with(|a| a.borrow().keys().copied().collect());
    for id in &ids {
        let ready = with_anim(*id, |a| match a.pending {
            Some(Pending::Play) => {
                if let Some(h) = a.hold {
                    a.start = Some(if a.rate == 0.0 { t } else { t - h / a.rate });
                    if a.rate != 0.0 {
                        a.hold = None;
                    }
                }
                a.pending = None;
                Some(a.ready)
            }
            Some(Pending::Pause) => {
                if let (Some(s), None) = (a.start, a.hold) {
                    a.hold = Some((t - s) * a.rate);
                }
                a.start = None;
                a.pending = None;
                Some(a.ready)
            }
            None => None,
        })
        .flatten();
        if let Some(r) = ready {
            crate::values::settle(r, false, &animation_value(*id));
        }
        update_finished(*id, false, false);
    }
    css_update(t);
    apply();
    if abi::microtask_checkpoint().is_err() {
        report_exception("a microtask");
    }
    let events = QUEUED.with(|q| std::mem::take(&mut *q.borrow_mut()));
    for (id, kind, current, timeline) in events {
        if ANIMS.with(|a| !a.borrow().contains_key(&id)) {
            continue;
        }
        let ev = with(|d| {
            let ev = d.new_event(kind, false, false, true);
            if let Ok(e) = d.event(ev) {
                e.playback = Some((current, timeline));
            }
            ev
        });
        let _ = fire(Target::Animation(id), ev);
    }
}

/// A CSS transition's or animation's own finish: its `finished` promise and `finish` event.
fn css_update(t: f64) {
    let css: Vec<(u64, NodeId, bool, String, f64)> = ANIMS.with(|a| {
        a.borrow().iter().filter_map(|(id, an)| match &an.source {
            Source::Css { node, transition, name, start } if !an.css_done => Some((*id, *node, *transition, name.clone(), *start)),
            _ => None,
        }).collect()
    });
    for (id, node, transition, name, start) in css {
        let info = css_info(node, transition, &name, start);
        let done = match &info {
            None => true,
            Some(i) => i.state == blitz_dom::CssAnimationState::Finished,
        };
        if done {
            let promise = with_anim(id, |a| {
                a.css_done = true;
                (!a.finished_settled).then(|| {
                    a.finished_settled = true;
                    a.finished
                })
            })
            .flatten();
            if let Some(p) = promise {
                crate::values::settle(p, false, &animation_value(id));
                queue_event(id, "finish", info.as_ref().map(|i| (i.delay + i.duration * i.iterations) * 1000.0), Some(t));
            }
        }
    }
}

/// The script animations' values now, on each element they animate (later animations over earlier ones), handed to
/// the document when they changed; the document renders every frame while one runs.
fn apply() {
    let t = now();
    let mut per_node: HashMap<NodeId, Vec<(String, String)>> = HashMap::new();
    let mut running = false;
    ANIMS.with(|a| {
        for anim in a.borrow().values() {
            let Source::Script { target: Some(target), frames, timing } = &anim.source else { continue };
            let state = anim.play_state(t);
            running |= state == "running" || anim.pending.is_some();
            let c = compute(timing, anim.current(t), anim.rate);
            let Some(p) = c.progress else { continue };
            let entry = per_node.entry(*target).or_default();
            for (name, value) in frame_values(frames, p, Some(*target)) {
                match entry.iter_mut().find(|(n, _)| *n == name) {
                    Some(slot) => slot.1 = value,
                    None => entry.push((name, value)),
                }
            }
        }
    });
    running |= QUEUED.with(|q| !q.borrow().is_empty());
    let changes: Vec<(NodeId, Option<Vec<(String, String)>>)> = APPLIED.with(|applied| {
        let mut applied = applied.borrow_mut();
        let mut changes = Vec::new();
        for (node, values) in &per_node {
            if applied.get(node) != Some(values) {
                changes.push((*node, Some(values.clone())));
            }
        }
        for node in applied.keys() {
            if !per_node.contains_key(node) {
                changes.push((*node, None));
            }
        }
        *applied = per_node;
        changes
    });
    with_quiet(|d| {
        for (node, values) in &changes {
            if d.doc.get_node(*node).is_some() {
                d.doc.set_script_animation_style(*node, values.as_deref());
            }
        }
        d.doc.script_animating = running;
    });
    if !changes.is_empty() {
        repaint();
    }
}

// ---- CSS transitions and animations ----------------------------------------------------------------------------------

fn css_info(node: NodeId, transition: bool, name: &str, start: f64) -> Option<blitz_dom::CssAnimationInfo> {
    with_quiet(|d| d.doc.css_animations(node, false)).into_iter().find(|i| i.transition == transition && i.name == name && (i.start - start).abs() < 1e-9)
}

/// The Animation object of a CSS transition or animation Stylo runs (one per transition or animation).
fn css_anim(info: &blitz_dom::CssAnimationInfo) -> u64 {
    let found = ANIMS.with(|a| {
        a.borrow().iter().find_map(|(id, an)| match &an.source {
            Source::Css { node, transition, name, start } if *node == info.node && *transition == info.transition && *name == info.name && (*start - info.start).abs() < 1e-9 => Some(*id),
            _ => None,
        })
    });
    if let Some(id) = found {
        return id;
    }
    let id = new_anim(Source::Css { node: info.node, transition: info.transition, name: info.name.clone(), start: info.start }, String::new());
    with_anim(id, |a| a.start = Some((info.start - info.delay) * 1000.0));
    id
}

/// `getAnimations()`: the CSS transitions and animations on `root` (its subtree with `subtree`; the whole document
/// for the document), then the script animations whose effect targets them and is current or in effect, in their
/// creation order.
pub fn get_animations(root: NodeId, subtree: bool) -> Value {
    resolve_now();
    let t = now();
    let infos = with_quiet(|d| d.doc.css_animations(root, subtree));
    let mut out: Vec<Value> = infos.iter().map(|i| animation_value(css_anim(i))).collect();
    let script: Vec<u64> = ANIMS.with(|a| {
        a.borrow().iter().filter_map(|(id, an)| {
            let Source::Script { target: Some(target), timing, .. } = &an.source else { return None };
            let inside = *target == root || (subtree && with_quiet(|d| {
                let mut at = d.parent(*target);
                while let Some(p) = at {
                    if p == root {
                        return true;
                    }
                    at = d.parent(p);
                }
                false
            }));
            if !inside || !with_quiet(|d| d.connected(*target)) {
                return None;
            }
            let c = compute(timing, an.current(t), an.rate);
            let current = c.phase == "active" || (c.phase == "before" && an.rate >= 0.0) || (c.phase == "after" && an.rate < 0.0);
            (current || c.progress.is_some()).then_some(*id)
        }).collect()
    });
    out.extend(script.into_iter().map(animation_value));
    crate::values::new_array(&out)
}

fn resolve_now() {
    with_quiet(|d| resolve_doc(&mut d.doc, "getAnimations"));
}

// ---- the members -----------------------------------------------------------------------------------------------------

/// `element.animate(keyframes, options)`: a KeyframeEffect on the element in a new Animation, played.
pub fn animate(target: NodeId, args: &[Value]) -> Result<Value, String> {
    const AT: &str = "animate' on 'Element";
    let mut frames = parse_keyframes(args.first(), AT)?;
    normalize(&mut frames);
    check_frames(&frames)?;
    let (timing, id_text) = parse_timing(args.get(1), AT)?;
    let id = new_anim(Source::Script { target: Some(target), frames, timing }, id_text);
    play(id)?;
    apply();
    Ok(animation_value(id))
}

fn ms(v: Option<f64>) -> Value {
    v.map_or(Value::Null, Value::Number)
}

fn timing_object(t: &Timing, computed: bool, extra: Option<(Option<f64>, &Computed)>) -> Result<Value, String> {
    let obj = crate::values::new_object();
    let Value::Object(r) = obj else { unreachable!() };
    let fill = match (t.fill, computed) {
        (Fill::Auto, true) | (Fill::None, _) => "none",
        (Fill::Auto, false) => "auto",
        (Fill::Forwards, _) => "forwards",
        (Fill::Backwards, _) => "backwards",
        (Fill::Both, _) => "both",
    };
    let direction = match t.direction {
        Direction::Normal => "normal",
        Direction::Reverse => "reverse",
        Direction::Alternate => "alternate",
        Direction::AlternateReverse => "alternate-reverse",
    };
    let duration = match (t.duration, computed) {
        (Some(d), _) => Value::Number(d),
        (None, true) => Value::Number(0.0),
        (None, false) => Value::Str("auto".into()),
    };
    let mut fields: Vec<(&str, Value)> = vec![
        ("delay", Value::Number(t.delay)),
        ("direction", Value::Str(direction.into())),
        ("duration", duration),
        ("easing", Value::Str(t.easing_text.clone())),
        ("endDelay", Value::Number(t.end_delay)),
        ("fill", Value::Str(fill.into())),
        ("iterationStart", Value::Number(t.iteration_start)),
        ("iterations", Value::Number(t.iterations)),
    ];
    if let Some((local, c)) = extra {
        fields.push(("activeDuration", Value::Number(active_duration(t))));
        fields.push(("currentIteration", ms(c.iteration)));
        fields.push(("endTime", Value::Number(end_time_of(t))));
        fields.push(("localTime", ms(local)));
        fields.push(("progress", ms(c.progress.map(|_| progress_untransformed(t, local)))));
    }
    for (k, v) in fields {
        crate::values::set(r, k, v)?;
    }
    Ok(obj)
}

/// getComputedTiming's `progress`: the directed iteration progress before the easing.
fn progress_untransformed(t: &Timing, local: Option<f64>) -> f64 {
    let mut flat = t.clone();
    flat.easing = Easing::Linear;
    compute(&flat, local, 1.0).progress.unwrap_or(0.0)
}

fn keyframes_object(frames: &[Frame]) -> Result<Value, String> {
    let mut list = Vec::new();
    for f in frames {
        let obj = crate::values::new_object();
        let Value::Object(r) = obj else { unreachable!() };
        crate::values::set(r, "offset", f.offset.map_or(Value::Null, Value::Number))?;
        crate::values::set(r, "easing", Value::Str(f.easing_text.clone()))?;
        crate::values::set(r, "composite", Value::Str("auto".into()))?;
        for (_, js, v) in &f.props {
            crate::values::set(r, js, Value::Str(v.clone()))?;
        }
        crate::values::set(r, "computedOffset", Value::Number(f.computed))?;
        list.push(obj);
    }
    Ok(crate::values::new_array(&list))
}

/// A CSS property name as a keyframe's member (`min-height` is `minHeight`).
fn js_name(css: &str) -> String {
    if css == "float" {
        return "cssFloat".into();
    }
    let mut out = String::new();
    let mut up = false;
    for c in css.chars() {
        if c == '-' {
            up = true;
        } else if up {
            out.push(c.to_ascii_uppercase());
            up = false;
        } else {
            out.push(c);
        }
    }
    out
}

fn css_frames(info: &blitz_dom::CssAnimationInfo) -> Vec<Frame> {
    info.keyframes.iter().map(|(offset, easing, values)| Frame {
        offset: Some(*offset),
        computed: *offset,
        easing: parse_easing(easing).unwrap_or(Easing::Linear),
        easing_text: easing.clone(),
        props: values.iter().map(|(p, v)| (p.clone(), js_name(p), v.clone())).collect(),
    }).collect()
}

fn css_timing(info: &blitz_dom::CssAnimationInfo) -> Timing {
    Timing {
        delay: info.delay * 1000.0,
        duration: Some(info.duration * 1000.0),
        iterations: info.iterations,
        easing: if info.transition { parse_easing(&info.easing).unwrap_or(Easing::Linear) } else { Easing::Linear },
        easing_text: if info.transition { info.easing.clone() } else { "linear".into() },
        ..Default::default()
    }
}

/// The state of an animation for its members: a script one's own, a CSS one's from Stylo now.
fn css_of(id: u64) -> Option<(bool, String, Option<blitz_dom::CssAnimationInfo>)> {
    let (node, transition, name, start) = ANIMS.with(|a| a.borrow().get(&id).and_then(|an| match &an.source {
        Source::Css { node, transition, name, start } => Some((*node, *transition, name.clone(), *start)),
        _ => None,
    }))?;
    Some((transition, name.clone(), css_info(node, transition, &name, start)))
}

pub fn get(h: Handle, name: &str) -> Result<Option<Value>, String> {
    let t = now();
    match h {
        Handle::Timeline => Ok(match name {
            "currentTime" => Some(Value::Number(t)),
            _ => None,
        }),
        Handle::Animation(id) => {
            if let Some((transition, css_name, info)) = css_of(id) {
                let state = match &info {
                    None => "idle",
                    Some(i) => match i.state {
                        blitz_dom::CssAnimationState::Paused(_) => "paused",
                        blitz_dom::CssAnimationState::Finished => "finished",
                        blitz_dom::CssAnimationState::Canceled => "idle",
                        _ => "running",
                    },
                };
                return Ok(Some(match name {
                    "transitionProperty" if transition => Value::Str(css_name),
                    "animationName" if !transition => Value::Str(css_name),
                    "playState" => Value::Str(state.into()),
                    "pending" => Value::Bool(false),
                    "currentTime" => ms(info.as_ref().map(|i| (t / 1000.0 - (i.start - i.delay)) * 1000.0)),
                    "startTime" => ms(info.as_ref().map(|i| (i.start - i.delay) * 1000.0)),
                    "playbackRate" => Value::Number(1.0),
                    "effect" => objects::aux_value(Aux::Anim(Handle::Effect(id))),
                    "timeline" => objects::aux_value(Aux::Anim(Handle::Timeline)),
                    "finished" => Value::Object(with_anim(id, |a| a.finished).unwrap()),
                    "ready" => Value::Object(with_anim(id, |a| a.ready).unwrap()),
                    "replaceState" => Value::Str("active".into()),
                    "id" => Value::Str(with_anim(id, |a| a.id_text.clone()).unwrap_or_default()),
                    _ => return Ok(None),
                }));
            }
            let got = with_anim(id, |a| -> Option<Value> {
                Some(match name {
                    "playState" => Value::Str(a.play_state(t).into()),
                    "pending" => Value::Bool(a.pending.is_some()),
                    "currentTime" => ms(a.current(t)),
                    "startTime" => ms(a.start),
                    "playbackRate" => Value::Number(a.rate),
                    "finished" => Value::Object(a.finished),
                    "ready" => Value::Object(a.ready),
                    "id" => Value::Str(a.id_text.clone()),
                    "replaceState" => Value::Str("active".into()),
                    _ => return None,
                })
            })
            .flatten();
            Ok(got.or_else(|| match name {
                "effect" => Some(objects::aux_value(Aux::Anim(Handle::Effect(id)))),
                "timeline" => Some(objects::aux_value(Aux::Anim(Handle::Timeline))),
                _ => None,
            }))
        }
        Handle::Effect(id) => {
            if let Some((_, _, info)) = css_of(id) {
                return Ok(Some(match name {
                    "target" => info.as_ref().map_or(Value::Null, |i| Value::Object(objects::node_ref(i.node))),
                    "pseudoElement" => Value::Null,
                    "composite" => Value::Str("replace".into()),
                    "iterationComposite" => Value::Str("replace".into()),
                    _ => return Ok(None),
                }));
            }
            Ok(with_anim(id, |a| match (&a.source, name) {
                (Source::Script { target, .. }, "target") => Some(target.map_or(Value::Null, |n| Value::Object(objects::node_ref(n)))),
                (_, "pseudoElement") => Some(Value::Null),
                (_, "composite" | "iterationComposite") => Some(Value::Str("replace".into())),
                _ => None,
            })
            .flatten())
        }
    }
}

pub fn set(h: Handle, name: &str, value: Value) -> Result<bool, String> {
    let Handle::Animation(id) = h else { return Ok(false) };
    if css_of(id).is_some() && matches!(name, "currentTime" | "startTime" | "playbackRate") {
        return Err(format!("scriptc: setting '{name}' of a CSS transition or animation is not supported natively yet"));
    }
    match name {
        "currentTime" => {
            let seek = match value {
                Value::Null => None,
                v => Some(num_of(&v).filter(|x| x.is_finite()).ok_or("Failed to set the 'currentTime' property on 'Animation': The provided double value is non-finite.")?),
            };
            set_current(id, seek)?;
        }
        "startTime" => set_start(id, num_of(&value).filter(|x| x.is_finite())),
        "playbackRate" => set_rate(id, num_of(&value).filter(|x| x.is_finite()).ok_or("Failed to set the 'playbackRate' property on 'Animation': The provided double value is non-finite.")?),
        "id" => {
            with_anim(id, |a| a.id_text = objects::to_display(&value));
        }
        _ => return Ok(false),
    }
    apply();
    Ok(true)
}

pub const ANIMATION_METHODS: &[&str] = &["play", "pause", "finish", "cancel", "reverse", "updatePlaybackRate", "persist", "commitStyles", "addEventListener", "removeEventListener", "dispatchEvent"];
pub const EFFECT_METHODS: &[&str] = &["getKeyframes", "getTiming", "getComputedTiming"];

pub fn has_method(h: Handle, name: &str) -> bool {
    match h {
        Handle::Animation(_) => ANIMATION_METHODS.contains(&name),
        Handle::Effect(_) => EFFECT_METHODS.contains(&name),
        Handle::Timeline => false,
    }
}

pub fn call(h: Handle, name: &str, args: &[Value]) -> Result<Value, String> {
    let t = now();
    match h {
        Handle::Animation(id) => {
            match name {
                "addEventListener" | "removeEventListener" => return listener(Target::Animation(id), name == "addEventListener", args),
                "dispatchEvent" => return dispatch_event_arg(Target::Animation(id), args),
                _ => {}
            }
            if let Some((transition, css_name, info)) = css_of(id) {
                return match name {
                    "cancel" => {
                        if let Some(i) = info {
                            with(|d| d.doc.cancel_css_animation(i.node, transition, &css_name));
                            let (old, settled) = with_anim(id, |a| {
                                a.css_done = true;
                                (std::mem::replace(&mut a.finished, new_promise()), std::mem::replace(&mut a.finished_settled, false))
                            })
                            .unwrap();
                            if !settled {
                                crate::values::settle(old, true, &abort_error());
                            }
                            drop_promise(old);
                            queue_event(id, "cancel", None, Some(t));
                            repaint();
                        }
                        Ok(Value::Undefined)
                    }
                    _ => Err(format!("scriptc: '{name}' on a CSS {} is not supported natively yet", if transition { "transition" } else { "animation" })),
                };
            }
            match name {
                "play" => play(id)?,
                "pause" => pause(id)?,
                "finish" => finish(id)?,
                "cancel" => cancel(id),
                "reverse" => {
                    let rate = with_anim(id, |a| a.rate).unwrap_or(1.0);
                    set_rate(id, -rate);
                    play(id)?;
                }
                "updatePlaybackRate" => set_rate(id, args.first().and_then(num_of).filter(|x| x.is_finite()).ok_or("Failed to execute 'updatePlaybackRate' on 'Animation': The provided double value is non-finite.")?),
                "persist" => {}
                "commitStyles" => commit_styles(id)?,
                _ => return Err(format!("{name} is not a function")),
            }
            apply();
            Ok(Value::Undefined)
        }
        Handle::Effect(id) => {
            if let Some((_, _, info)) = css_of(id) {
                let Some(info) = info else { return Ok(Value::Null) };
                let timing = css_timing(&info);
                return match name {
                    "getKeyframes" => keyframes_object(&css_frames(&info)),
                    "getTiming" => timing_object(&timing, false, None),
                    _ => {
                        let local = Some((t / 1000.0 - (info.start - info.delay)) * 1000.0);
                        timing_object(&timing, true, Some((local, &compute(&timing, local, 1.0))))
                    }
                };
            }
            let (frames, timing, local, rate) = with_anim(id, |a| match &a.source {
                Source::Script { frames, timing, .. } => (frames.clone(), timing.clone(), a.current(t), a.rate),
                _ => unreachable!(),
            })
            .ok_or("a released animation")?;
            match name {
                "getKeyframes" => keyframes_object(&frames),
                "getTiming" => timing_object(&timing, false, None),
                _ => timing_object(&timing, true, Some((local, &compute(&timing, local, rate)))),
            }
        }
        Handle::Timeline => Err(format!("{name} is not a function")),
    }
}

/// `commitStyles()`: the effect's values now written to the target's `style`.
fn commit_styles(id: u64) -> Result<(), String> {
    let t = now();
    let (target, values) = with_anim(id, |a| match &a.source {
        Source::Script { target, frames, timing } => {
            let c = compute(timing, a.current(t), a.rate);
            (*target, c.progress.map(|p| frame_values(frames, p, *target)).unwrap_or_default())
        }
        _ => (None, Vec::new()),
    })
    .ok_or("a released animation")?;
    let Some(target) = target else { return Ok(()) };
    with(|d| {
        let mut m = d.mutate();
        for (name, value) in &values {
            m.set_style_property(target, name, value);
        }
    });
    Ok(())
}

pub fn display(h: Handle) -> String {
    match h {
        Handle::Animation(id) => match css_of(id) {
            Some((true, _, _)) => "[object CSSTransition]".into(),
            Some((false, _, _)) => "[object CSSAnimation]".into(),
            None => "[object Animation]".into(),
        },
        Handle::Effect(_) => "[object KeyframeEffect]".into(),
        Handle::Timeline => "[object DocumentTimeline]".into(),
    }
}

pub fn interfaces(h: Handle) -> Vec<&'static str> {
    match h {
        Handle::Animation(id) => match css_of(id) {
            Some((true, _, _)) => vec!["Animation", "CSSTransition"],
            Some((false, _, _)) => vec!["Animation", "CSSAnimation"],
            None => vec!["Animation"],
        },
        Handle::Effect(_) => vec!["AnimationEffect", "KeyframeEffect"],
        Handle::Timeline => vec!["AnimationTimeline", "DocumentTimeline"],
    }
}

pub const INTERFACES: &[&str] = &["Animation", "CSSTransition", "CSSAnimation", "AnimationEffect", "KeyframeEffect", "AnimationTimeline", "DocumentTimeline", "AnimationPlaybackEvent"];
