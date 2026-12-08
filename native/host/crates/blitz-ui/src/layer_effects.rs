//! Effects on compositor layers: a layer's texture drawn into the window's composite through a shader, in place of
//! the plain blit, so an effect animates by re-compositing and never repaints the layer.
//!
//! An element asks for effects with the custom property `--layer-effect` (read from Stylo's computed custom
//! properties, [`element_effect_text`]); an element with one is promoted to a layer. Effects are decorative: they never
//! change hit-testing, the DOM, or focus. With no effect, or a zero-strength one, the pixels are the plain layer's
//! within ±1 per channel.
//!
//! Syntax (a space-separated list, at most one of each family; a later one of a family replaces an earlier one):
//!
//! ```text
//! --layer-effect: none
//! --layer-effect: ripple(<x> <y>, <amplitude>, <wavelength>, <speed>, <duration> [infinite])
//! --layer-effect: glow(<color>, <radius>, <strength>, <period>)
//! --layer-effect: dissolve(<progress> | in <time> | out <time>, <edge>, <edge-color>, <grain>)
//! --layer-effect: wipe(<progress> | in <time> | out <time>, <angle>, <softness>)
//! --layer-effect: liquid(<color>, <slosh>, <drain-color>, <drain-time>, <right | up>)
//! --layer-effect: shockwave(<amplitude>, <wavelength>, <speed>, <duration>)
//! --layer-effect: rune(<color>, <width>, <duration>, <inset>, <loop <period>>)
//! --layer-effect: relief(<strength>, <pointer | angle>, <color>, <specular>, <band>)
//! --layer-effect: foil(<tier 1-4>, <strength>)
//! --layer-effect: theme(<steel | ember | lantern | smoke | water>, <band>, <color1>, <color2>, <strength>)
//! ```
//!
//! The second round's families (families.rs) react to values, triggers, the pointer and the root's settings
//! (inputs.rs: `--layer-effect-value`, `--layer-effect-trigger`, `--layer-effect-intensity`, `--layer-effect-motion`),
//! which never restart the effect's clock. `rune` and `theme` read the layer's distance field, made at half its
//! resolution when its texture changes (layer_field.wgsl); themes' motifs (layer_motifs.wgsl) read only that shape,
//! the shared noise and the palette (assets.rs), never the content's pixels, so they can be drawn as a band-only
//! overlay where the content cannot be read. Relief, foil, liquid and the displacements read the content.
//!
//! Every argument may be left off from the end, taking its default:
//! - `ripple`: a wave packet that runs out from a point and dies away. `<x> <y>`: the centre in the element's border
//!   box, px or % (50% 50%); `<amplitude>`: how far pixels move at the crest, px (6px); `<wavelength>`: crest to crest,
//!   px (48px); `<speed>`: how fast the front runs, px per second (480px); `<duration>`: how long it takes to die away
//!   (900ms), with `infinite` a new wave every duration.
//! - `glow`: the element's silhouette blurred, tinted and drawn under it. `<color>`: any CSS colour (rgb(255 255 255 /
//!   0.85)); `<radius>`: how far past the element's edge it reaches, px (12px, at most 128 device px); `<strength>`: a
//!   multiplier on its alpha (1); `<period>`: a pulse, the strength breathing between 40% and 100% (none).
//! - `dissolve`: the element breaks up into noise. The first argument is how far: a number from 0 (whole) to 1 (gone),
//!   or `out <time>` (0 to 1 over the time) or `in <time>` (1 to 0); `<edge>`: the width of the band that burns at the
//!   front, in noise units (0.08); `<edge-color>`: its tint (transparent: none); `<grain>`: the noise's cell, px (14px).
//! - `wipe`: the element is hidden from one side to the other. The first argument is as dissolve's; `<angle>`: the
//!   direction the wipe travels, as a CSS gradient's angle (90deg: left to right); `<softness>`: the ramp's width, px
//!   (24px).
//!
//! The effect's clock starts when the element's `--layer-effect` text changes (or first appears): a page re-triggers
//! a ripple by setting the property again with any change (a different centre, or a trailing count it does not read,
//! `ripple(...) /* 7 */` being kept as text by the cascade, is enough).
//!
//! The property inherits as every unregistered custom property does: an element carries an effect when its value
//! differs from its parent's ([`element_effect_text`]), so an effected element's descendants do not repeat it.
//!
//! On the web the property is inert: no browser runs a shader over an element's pixels (without HTML-in-Canvas), so
//! the web client shows those elements plain, as a page with no effect.
//!
//! The pass ([`LayerEffects`]) takes a layer's texture view (straight alpha, as Vello paints it), its transform into
//! the target, its opacity and clip, the element's border box in it, the effect's time and parameters ([`EffectDraw`]). [`LayerEffects::prepare`] writes the
//! frame's uniforms and (re)builds the glow masks a draw needs, before the render pass; [`LayerEffects::draw`] draws
//! one layer inside it, premultiplied-over.

use std::collections::HashMap;

use vello::wgpu;

pub mod assets;
pub mod families;
pub mod inputs;
pub mod materials;

pub use families::{FillAxis, Foil, Light, Liquid, Motif, Relief, Rune, Shockwave, Theme};
pub use materials::Materials;
pub use inputs::{ElementInputs, FrameInputs, Inputs, MAX_HITS, RootSettings};

/// The custom property an element's effects are read from (without its `--`).
pub const PROPERTY: &str = "layer-effect";

/// A length in the element's border box: CSS px, or a percentage of the box's side.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Position {
    Px(f32),
    Percent(f32),
}

impl Position {
    /// In CSS px, along a side `side` CSS px long.
    pub fn resolve(self, side: f32) -> f32 {
        match self {
            Position::Px(v) => v,
            Position::Percent(p) => side * p / 100.0,
        }
    }
}

/// `ripple(...)`: a wave packet running out from a point, dying away.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ripple {
    pub x: Position,
    pub y: Position,
    /// CSS px a pixel moves at the crest.
    pub amplitude: f32,
    /// CSS px crest to crest.
    pub wavelength: f32,
    /// CSS px per second the front runs.
    pub speed: f32,
    /// Seconds until it has died away (and, with `repeat`, until the next starts).
    pub duration: f32,
    pub repeat: bool,
}

impl Default for Ripple {
    fn default() -> Ripple {
        Ripple { x: Position::Percent(50.0), y: Position::Percent(50.0), amplitude: 6.0, wavelength: 48.0, speed: 480.0, duration: 0.9, repeat: false }
    }
}

/// `glow(...)`: the silhouette blurred, tinted and drawn under the element.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Glow {
    /// Straight sRGB, 0..1.
    pub color: [f32; 4],
    /// CSS px past the element's edge it reaches.
    pub radius: f32,
    pub strength: f32,
    /// Seconds per pulse; 0 is steady.
    pub period: f32,
}

impl Default for Glow {
    fn default() -> Glow {
        Glow { color: [1.0, 1.0, 1.0, 0.85], radius: 12.0, strength: 1.0, period: 0.0 }
    }
}

/// How far a transition has gone: fixed, or animated from the effect's start.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Progress {
    /// 0 whole, 1 gone.
    At(f32),
    /// From whole to gone over this many seconds.
    Out(f32),
    /// From gone to whole over this many seconds.
    In(f32),
}

impl Progress {
    /// How far it has gone `t` seconds after its start, 0..1.
    pub fn at(self, t: f32) -> f32 {
        match self {
            Progress::At(p) => p.clamp(0.0, 1.0),
            Progress::Out(d) => if d <= 0.0 { 1.0 } else { (t / d).clamp(0.0, 1.0) },
            Progress::In(d) => if d <= 0.0 { 0.0 } else { 1.0 - (t / d).clamp(0.0, 1.0) },
        }
    }

    fn animating(self, t: f32) -> bool {
        match self {
            Progress::At(_) => false,
            Progress::Out(d) | Progress::In(d) => t < d,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum TransitionKind {
    Dissolve {
        /// The burning band's width, in noise units (0..1).
        edge: f32,
        /// Straight sRGB; alpha is how strongly the band is tinted.
        edge_color: [f32; 4],
        /// CSS px per noise cell.
        grain: f32,
    },
    Wipe {
        /// Radians, as a CSS gradient's angle: 0 travels up, pi/2 right.
        angle: f32,
        /// CSS px the ramp is wide.
        softness: f32,
    },
}

/// `dissolve(...)` or `wipe(...)`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Transition {
    pub progress: Progress,
    pub kind: TransitionKind,
}

/// An element's effects, at most one of each family.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct EffectList {
    pub ripple: Option<Ripple>,
    pub glow: Option<Glow>,
    pub transition: Option<Transition>,
    pub liquid: Option<Liquid>,
    pub shockwave: Option<Shockwave>,
    pub rune: Option<Rune>,
    pub relief: Option<Relief>,
    pub foil: Option<Foil>,
    pub theme: Option<Theme>,
}

impl EffectList {
    /// `--layer-effect`'s value. `none` (or nothing) is an empty list; anything this does not read is an error, and the
    /// element then has no effect, as a browser drops a declaration it cannot parse.
    pub fn parse(text: &str) -> Result<EffectList, String> {
        let text = strip_comments(text);
        let mut list = EffectList::default();
        let mut rest = text.trim();
        if rest.is_empty() || rest.eq_ignore_ascii_case("none") {
            return Ok(list);
        }
        while !rest.is_empty() {
            let open = rest.find('(').ok_or_else(|| format!("expected an effect function at {rest:?}"))?;
            let name = rest[..open].trim().to_ascii_lowercase();
            let close = matching_paren(rest, open).ok_or_else(|| format!("unclosed {name}("))?;
            let args: Vec<&str> = split_top_level(&rest[open + 1..close]).into_iter().map(str::trim).collect();
            let args: &[&str] = if args.len() == 1 && args[0].is_empty() { &[] } else { &args };
            match name.as_str() {
                "ripple" => list.ripple = Some(parse_ripple(args)?),
                "glow" => list.glow = Some(parse_glow(args)?),
                "dissolve" => list.transition = Some(parse_dissolve(args)?),
                "wipe" => list.transition = Some(parse_wipe(args)?),
                "liquid" => list.liquid = Some(families::parse_liquid(args)?),
                "shockwave" => list.shockwave = Some(families::parse_shockwave(args)?),
                "rune" => list.rune = Some(families::parse_rune(args)?),
                "relief" => list.relief = Some(families::parse_relief(args)?),
                "foil" => list.foil = Some(families::parse_foil(args)?),
                "theme" => list.theme = Some(families::parse_theme(args)?),
                _ => return Err(format!("unknown effect {name:?}")),
            }
            rest = rest[close + 1..].trim_start();
        }
        Ok(list)
    }

    pub fn is_empty(&self) -> bool {
        self.ripple.is_none()
            && self.glow.is_none()
            && self.transition.is_none()
            && self.liquid.is_none()
            && self.shockwave.is_none()
            && self.rune.is_none()
            && self.relief.is_none()
            && self.foil.is_none()
            && self.theme.is_none()
    }

    /// Whether it has a family of the second round (liquid, shockwave, rune, relief, foil, theme): only the pass's whole
    /// shader draws it ([`LayerEffects::has_full`]).
    pub fn needs_full(&self) -> bool {
        self.liquid.is_some() || self.shockwave.is_some() || self.rune.is_some() || self.relief.is_some() || self.foil.is_some() || self.theme.is_some()
    }

    /// Whether it draws from where the pointer is (a relief lit from it, a foil's sheen): a pointer move changes it.
    pub fn follows_pointer(&self) -> bool {
        self.relief.is_some_and(|r| r.light == Light::Pointer && r.strength > 0.0) || self.foil.is_some_and(|f| f.strength > 0.0)
    }

    /// Whether the effect still changes `t` seconds after its start: the host keeps compositing frames while it does.
    pub fn animating(&self, t: f32) -> bool {
        self.animating_with(t, &FrameInputs::default())
    }

    /// [`Self::animating`] with the element's inputs at that time: a value easing, a recent event, the pointer's
    /// presence easing over a relief or foil, a continuous motif (unless the root reduces motion). A pointer at rest
    /// over a relief animates nothing: the window's next pointer move asks for a frame of its own
    /// (`LayerHooks::wants_frame`).
    pub fn animating_with(&self, t: f32, i: &FrameInputs) -> bool {
        let moving = !i.reduced_motion;
        let easing = |e: Option<(f32, f32)>| e.is_some_and(|(now, target)| (now - target).abs() > 1e-3);
        self.ripple.is_some_and(|r| r.repeat || t < r.duration)
            || self.glow.is_some_and(|g| g.period > 0.0)
            || self.transition.is_some_and(|tr| tr.progress.animating(t))
            || self.liquid.is_some_and(|l| easing(i.fill) || i.drain.is_some_and(|(_, age)| age < l.drain_time) || (moving && i.slosh.is_some_and(|(_, age)| age < 3.0)))
            || self.shockwave.is_some_and(|s| moving && i.hits.iter().flatten().any(|h| h.2 < s.duration))
            || self.rune.is_some_and(|r| (r.period > 0.0 && moving) || i.ready_age.is_some_and(|a| a < r.duration))
            || self.relief.is_some_and(|r| r.light == Light::Pointer && i.presence_easing)
            || self.foil.is_some_and(|_| moving || i.presence_easing)
            || self.theme.is_some_and(|th| th.strength * i.intensity > 0.0 && ((moving && i.time.is_none_or(|(_, running)| running)) || i.flash > 0.01 || i.level_easing))
    }

    /// Whether every effect is at zero strength at `t`: the layer composites as plain.
    pub fn is_identity(&self, t: f32) -> bool {
        self.state(t, 1.0, [0.0, 0.0, 1.0, 1.0]).is_identity()
    }

    /// The effects' values at `t` seconds after their start, for an element whose border box is `area` (x0, y0, x1, y1
    /// in its layer's texels) at `scale` texels per CSS px, with no inputs (no values, events or pointer).
    pub fn state(&self, t: f32, scale: f32, area: [f32; 4]) -> EffectState {
        self.state_with(t, scale, area, &FrameInputs::default())
    }

    /// [`Self::state`] with the element's inputs at that time.
    pub fn state_with(&self, t: f32, scale: f32, area: [f32; 4], i: &FrameInputs) -> EffectState {
        let size = (area[2] - area[0], area[3] - area[1]);
        let mut s = EffectState::default();
        self.state_second(t, scale, area, i, &mut s);
        let progress = self.transition.map_or(0.0, |tr| tr.progress.at(t));
        if let Some(r) = self.ripple.filter(|r| r.duration > 0.0 && r.amplitude != 0.0) {
            let local = if r.repeat { t.rem_euclid(r.duration) } else { t };
            if (0.0..r.duration).contains(&local) {
                let life = 1.0 - local / r.duration;
                let amplitude = r.amplitude * scale * life * life;
                let (w, h) = (size.0 / scale, size.1 / scale);
                s.ripple = [area[0] + r.x.resolve(w) * scale, area[1] + r.y.resolve(h) * scale, amplitude, (r.wavelength * scale).max(1.0)];
                s.ripple_front = r.speed * scale * local;
                // The displacement fades over twice its amplitude in from the box's edge (at least 4 texels).
                s.ripple_pin = (2.0 * amplitude.abs()).max(4.0);
            }
        }
        if let Some(g) = self.glow.filter(|g| g.radius > 0.0) {
            let pulse = if g.period > 0.0 { 0.7 + 0.3 * (std::f32::consts::TAU * t / g.period).cos() } else { 1.0 };
            let strength = g.color[3] * g.strength * pulse * (1.0 - progress);
            if strength > 0.0 {
                s.glow = [g.color[0], g.color[1], g.color[2], strength];
                s.glow_pad = (g.radius * scale).ceil().clamp(1.0, MAX_GLOW_PAD as f32) as u32;
            }
        }
        if let Some(tr) = self.transition.filter(|_| progress > 0.0) {
            match tr.kind {
                TransitionKind::Dissolve { edge, edge_color, grain } => {
                    let edge = edge.max(0.0);
                    // The threshold runs from -edge (nothing gone, no band) to 1 (all gone).
                    s.transition = [1.0, progress * (1.0 + edge) - edge, edge, (grain * scale).max(1.0)];
                    s.edge = edge_color;
                }
                TransitionKind::Wipe { angle, softness } => {
                    let dir = [angle.sin(), -angle.cos()];
                    let extent = (size.0 * dir[0]).abs() + (size.1 * dir[1]).abs();
                    let soft = if extent > 0.0 { (softness * scale).max(0.0) / extent } else { 0.0 };
                    s.transition = [2.0, progress * (1.0 + soft) - soft, soft, 0.0];
                    s.direction = [dir[0], dir[1], extent.max(1.0)];
                }
            }
        }
        s
    }
}

impl EffectList {
    /// The second round's families into `s` (layer_effects.wgsl's `Fx` from `pointer` on).
    fn state_second(&self, t: f32, scale: f32, area: [f32; 4], i: &FrameInputs, s: &mut EffectState) {
        let (w, h) = ((area[2] - area[0]) / scale, (area[3] - area[1]) / scale);
        let at = |x: Position, y: Position| [area[0] + x.resolve(w) * scale, area[1] + y.resolve(h) * scale];
        let moving = !i.reduced_motion;
        if let Some([x, y]) = i.pointer {
            s.pointer = [area[0] + x * scale, area[1] + y * scale, i.presence, 80.0 * scale];
        } else {
            s.pointer = [0.0, 0.0, i.presence, 80.0 * scale];
        }
        s.time = if moving { i.time.map_or(t, |(own, _)| own) } else { 1.7 };
        s.theme2 = [s.time, scale, 1.0, 1.0];
        if let (Some(l), Some((level, target))) = (self.liquid, i.fill) {
            let axis = if l.axis == FillAxis::Up { 1.0 } else { 0.0 };
            s.liquid = [1.0, level, target, axis];
            let (top, strength) = match i.drain {
                Some((top, age)) if top > level && l.drain_time > 0.0 => (top, (2.0 * (1.0 - age / l.drain_time)).clamp(0.0, 1.0)),
                _ => (0.0, 0.0),
            };
            let (slosh, phase) = match i.slosh {
                Some((amount, age)) if moving && l.slosh > 0.0 => (l.slosh * scale * amount * (-age / 0.6).exp(), age * 9.0),
                _ => (0.0, 0.0),
            };
            s.liquid2 = [top, strength, slosh, phase];
            s.liquid_color = l.color;
            s.drain_color = l.drain_color;
        }
        if let Some(sw) = self.shockwave.filter(|sw| moving && sw.amplitude != 0.0 && sw.duration > 0.0) {
            let mut most: f32 = 0.0;
            for (slot, hit) in s.hits.iter_mut().zip(i.hits.iter()) {
                if let Some((x, y, age)) = *hit
                    && age < sw.duration
                {
                    let life = 1.0 - age / sw.duration;
                    let amplitude = sw.amplitude * scale * life * life;
                    let c = at(x, y);
                    *slot = [c[0], c[1], amplitude, sw.speed * scale * age];
                    most = most.max(amplitude.abs());
                }
            }
            s.shock = [(sw.wavelength * scale).max(1.0), (2.0 * most).max(4.0), if most > 0.0 { (sw.amplitude * scale).abs() } else { 0.0 }, 0.0];
        }
        if let Some(r) = self.rune {
            const TAIL: f32 = 0.35;
            let rune = if r.period > 0.0 {
                // A continuous trace over a dimmer ring; held still, the ring alone.
                if moving { Some([1.0, (t / r.period).fract(), TAIL, 0.35]) } else { Some([1.0, 0.0, 0.0, 0.6]) }
            } else {
                match i.ready_age {
                    Some(age) if age < r.duration => {
                        let k = age / r.duration;
                        // One lap; held still, the whole ring fading.
                        if moving && !r.fade { Some([1.0, k * (1.0 + TAIL), TAIL, -1.0]) } else { Some([1.0 - k, 0.0, 0.0, 1.0]) }
                    }
                    _ => None,
                }
            };
            if let Some(rune) = rune {
                s.rune = rune;
                s.rune2 = [r.width * scale, (r.inset + r.width * 0.5) * scale, 0.0, 0.0];
                s.rune_color = r.color;
                s.needs_field = true;
            }
        }
        if let Some(r) = self.relief.filter(|r| r.strength > 0.0) {
            // The light 45 degrees above the plane, from its direction (a CSS angle: 0 from above), or from the top left
            // while the pointer leads it.
            let from = match r.light {
                Light::Angle(a) => a,
                Light::Pointer => -std::f32::consts::FRAC_PI_4,
            };
            let k = std::f32::consts::FRAC_1_SQRT_2;
            s.relief = [r.strength, r.specular, from.sin() * k, -from.cos() * k];
            s.relief2 = [k, if r.light == Light::Pointer { 1.0 } else { 0.0 }, r.band * scale, 0.0];
            s.relief_color = r.color;
            if r.band > 0.0 {
                s.needs_field = true;
            }
        }
        if let Some(f) = self.foil.filter(|f| f.strength > 0.0) {
            let drift = if moving { t * 0.03 } else { 0.0 };
            let lead = i.pointer.map_or(0.0, |[x, _]| (x / w.max(1.0) - 0.5) * 0.8);
            let phase = lead * i.presence + drift * (1.0 - i.presence);
            const SPARKLE: [f32; 4] = [0.004, 0.008, 0.014, 0.022];
            s.foil = [f.strength, (f.tier.clamp(1, 4) - 1) as f32, phase, SPARKLE[(f.tier.clamp(1, 4) - 1) as usize]];
            s.foil2 = [if moving { (t * 10.0).floor() } else { 0.0 }, 0.0, 0.0, 0.0];
        }
        if let Some(th) = self.theme {
            let strength = th.strength * i.intensity;
            if strength > 0.0 {
                let activity = (0.25 + 0.75 * i.level + i.flash).clamp(0.0, 1.0);
                s.theme = [th.motif.id() as f32, (th.band * scale).max(1.0), strength, activity];
                s.theme2 = [s.time, scale, th.saturation, th.size];
                s.theme_c1 = th.color1;
                s.theme_c2 = th.color2;
                s.needs_field = true;
            }
        }
    }
}

/// The largest glow pad (texels past the layer's edge) a mask takes.
pub const MAX_GLOW_PAD: u32 = 128;

/// An effect list's values at one time, in texels: what the shader reads (layer_effects.wgsl's `Fx`, its vec4s named
/// alike).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct EffectState {
    /// Centre x, y; amplitude now (0: off); wavelength.
    pub ripple: [f32; 4],
    pub ripple_front: f32,
    pub ripple_pin: f32,
    /// Straight rgb and alpha times strength now (0: off).
    pub glow: [f32; 4],
    pub glow_pad: u32,
    /// Kind (0 none, 1 dissolve, 2 wipe), threshold, band or softness, grain.
    pub transition: [f32; 4],
    pub direction: [f32; 3],
    pub edge: [f32; 4],
    pub pointer: [f32; 4],
    pub liquid: [f32; 4],
    pub liquid2: [f32; 4],
    pub liquid_color: [f32; 4],
    pub drain_color: [f32; 4],
    pub hits: [[f32; 4]; MAX_HITS],
    pub shock: [f32; 4],
    pub rune: [f32; 4],
    pub rune2: [f32; 4],
    pub rune_color: [f32; 4],
    pub relief: [f32; 4],
    pub relief2: [f32; 4],
    pub relief_color: [f32; 4],
    pub foil: [f32; 4],
    pub foil2: [f32; 4],
    pub theme: [f32; 4],
    pub theme2: [f32; 4],
    pub theme_c1: [f32; 4],
    pub theme_c2: [f32; 4],
    /// The second round's time (held still under reduced motion).
    pub time: f32,
    /// A theme or rune reads the layer's distance field.
    pub needs_field: bool,
}

impl EffectState {
    pub fn is_identity(&self) -> bool {
        let liquid_still = self.liquid[0] == 0.0
            || (self.liquid[1] == self.liquid[2] && self.liquid_color[3] <= 0.0 && self.liquid2[1] * self.drain_color[3] <= 0.0 && self.liquid2[2] == 0.0);
        self.ripple[2] == 0.0
            && self.glow[3] <= 0.0
            && self.transition[0] == 0.0
            && liquid_still
            && self.hits.iter().all(|h| h[2] == 0.0)
            && (self.rune[0] <= 0.0 || self.rune_color[3] <= 0.0)
            && self.relief[0] <= 0.0
            && self.foil[0] <= 0.0
            && (self.theme[0] == 0.0 || self.theme[2] <= 0.0)
    }
}

/// An element's effects and when they started: the clock restarts whenever the property's text changes. Its inputs
/// (values, triggers, the pointer: inputs.rs) are kept across such changes.
#[derive(Clone, Debug)]
pub struct ElementEffect {
    pub text: String,
    pub effects: EffectList,
    /// The time (seconds, the caller's clock) the text was first seen.
    pub started: f64,
    pub inputs: ElementInputs,
}

impl ElementEffect {
    /// None when `text` names no effect or does not parse (the reason printed when `SCRIPTC_HOST_TRACE` is set).
    pub fn new(text: &str, now: f64) -> Option<ElementEffect> {
        match EffectList::parse(text) {
            Ok(effects) if !effects.is_empty() => Some(ElementEffect { text: text.to_string(), effects, started: now, inputs: ElementInputs::default() }),
            Ok(_) => None,
            Err(e) => {
                if std::env::var_os("SCRIPTC_HOST_TRACE").is_some() {
                    eprintln!("layer effect: {e} in {text:?}");
                }
                None
            }
        }
    }

    /// The text as it stands now: a new text restarts the clock (answers whether it did). An empty or unreadable text
    /// leaves no effects.
    pub fn update(&mut self, text: &str, now: f64) -> bool {
        if text == self.text {
            return false;
        }
        match ElementEffect::new(text, now) {
            Some(e) => {
                let inputs = std::mem::take(&mut self.inputs);
                *self = ElementEffect { inputs, ..e };
            }
            None => {
                self.text = text.to_string();
                self.effects = EffectList::default();
                self.started = now;
            }
        }
        true
    }

    /// Seconds since the clock started.
    pub fn elapsed(&self, now: f64) -> f32 {
        (now - self.started).max(0.0) as f32
    }
}

/// The effects of the elements a compositor draws as layers, kept frame to frame: each one's text and clock. The
/// document's thread syncs it after a resolve ([`Self::sync`]); what a frame composites is copied out of it
/// ([`ElementEffect`] is plain data), so a compositor on another thread animates an effect at every vsync from its
/// `started` time without asking the document again.
#[derive(Default)]
pub struct EffectTracker {
    by_node: HashMap<blitz_dom::NodeId, ElementEffect>,
    /// The root's settings at the last sync.
    pub root: RootSettings,
}

impl EffectTracker {
    /// The effects of `nodes` (the layers' elements) as their computed styles stand at `now`: a changed text restarts
    /// its clock, an element with no effect (or one not listed) is forgotten. Answers whether any element's effect
    /// changed. The document must be resolved.
    pub fn sync(&mut self, doc: &blitz_dom::BaseDocument, nodes: impl IntoIterator<Item = blitz_dom::NodeId>, now: f64) -> bool {
        let mut changed = false;
        let mut seen: Vec<blitz_dom::NodeId> = Vec::new();
        self.root = RootSettings::of(doc);
        for node in nodes {
            let Some(text) = element_effect_text(doc, node) else { continue };
            seen.push(node);
            match self.by_node.get_mut(&node) {
                Some(e) => changed |= e.update(&text, now),
                None => {
                    if let Some(e) = ElementEffect::new(&text, now) {
                        self.by_node.insert(node, e);
                        changed = true;
                    }
                }
            }
            // Its values and triggers (which never restart the clock), and the root's settings.
            if let Some(e) = self.by_node.get_mut(&node) {
                let values = inputs::custom_property(doc, node, inputs::VALUE_PROPERTY);
                let triggers = inputs::custom_property(doc, node, inputs::TRIGGER_PROPERTY);
                e.inputs.sync_values(values.as_deref(), now);
                e.inputs.sync_triggers(triggers.as_deref(), now);
                e.inputs.inputs.root = self.root;
            }
        }
        let before = self.by_node.len();
        self.by_node.retain(|node, e| seen.contains(node) && !e.effects.is_empty());
        changed || self.by_node.len() != before
    }

    /// The element's effect, if it has one.
    pub fn get(&self, node: blitz_dom::NodeId) -> Option<&ElementEffect> {
        self.by_node.get(&node)
    }

    /// The pointer over `node`'s layer at `now`: in its border box (CSS px) or None when away, and whether it is over
    /// the element itself.
    pub fn set_pointer(&mut self, node: blitz_dom::NodeId, at: Option<[f32; 2]>, inside: bool, now: f64) {
        if let Some(e) = self.by_node.get_mut(&node) {
            e.inputs.set_pointer(at, inside, now);
        }
    }

    /// The elements it tracks.
    pub fn nodes(&self) -> impl Iterator<Item = blitz_dom::NodeId> + '_ {
        self.by_node.keys().copied()
    }

    /// Whether any effect still changes at `now`: the compositor keeps compositing frames while one does.
    pub fn animating(&self, now: f64) -> bool {
        self.by_node.values().any(|e| e.effects.animating_with(e.elapsed(now), &e.inputs.inputs.at(now)))
    }

    pub fn is_empty(&self) -> bool {
        self.by_node.is_empty()
    }
}

/// The element's own `--layer-effect` text: its computed value when that differs from its parent's (the property
/// inherits), else None. The document must be resolved.
pub fn element_effect_text(doc: &blitz_dom::BaseDocument, node: blitz_dom::NodeId) -> Option<String> {
    let name = blitz_dom::Atom::from(PROPERTY);
    let value_of = |id: blitz_dom::NodeId| -> Option<String> {
        let styles = doc.get_node(id)?.primary_styles()?;
        let value = styles.custom_properties().get_for_cssom(&name)?;
        Some(value.to_variable_value().css)
    };
    let own = value_of(node)?;
    let parent = doc.get_node(node).and_then(|n| n.parent).and_then(value_of);
    if parent.as_deref() == Some(own.as_str()) {
        return None;
    }
    Some(own)
}

/// Whether `node` carries an effect of its own that parses ([`element_effect_text`], [`EffectList::parse`]): a
/// promotion reason, as `will-change` is.
pub fn has_layer_effect(doc: &blitz_dom::BaseDocument, node: blitz_dom::NodeId) -> bool {
    element_effect_text(doc, node).is_some_and(|t| EffectList::parse(&t).is_ok_and(|l| !l.is_empty()))
}

// ---- parsing -------------------------------------------------------------------------------------------------------

fn strip_comments(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find("/*") {
        out.push_str(&rest[..at]);
        match rest[at + 2..].find("*/") {
            Some(end) => rest = &rest[at + 2 + end + 2..],
            None => return out,
        }
        out.push(' ');
    }
    out.push_str(rest);
    out
}

fn matching_paren(s: &str, open: usize) -> Option<usize> {
    let mut depth = 0i32;
    for (i, c) in s.char_indices().skip_while(|(i, _)| *i < open) {
        match c {
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            _ => {}
        }
    }
    None
}

/// `s` split on commas outside parentheses.
fn split_top_level(s: &str) -> Vec<&str> {
    let (mut out, mut depth, mut from) = (Vec::new(), 0i32, 0usize);
    for (i, c) in s.char_indices() {
        match c {
            '(' => depth += 1,
            ')' => depth -= 1,
            ',' if depth == 0 => {
                out.push(&s[from..i]);
                from = i + 1;
            }
            _ => {}
        }
    }
    out.push(&s[from..]);
    out
}

fn number(s: &str) -> Option<f32> {
    s.trim().parse::<f32>().ok().filter(|v| v.is_finite())
}

/// A length in px (a bare 0 too).
fn length(s: &str) -> Result<f32, String> {
    let s = s.trim().to_ascii_lowercase();
    if let Some(v) = s.strip_suffix("px").and_then(number) {
        return Ok(v);
    }
    match number(&s) {
        Some(v) if v == 0.0 => Ok(0.0),
        _ => Err(format!("expected a length in px, got {s:?}")),
    }
}

fn position(s: &str) -> Result<Position, String> {
    let s = s.trim().to_ascii_lowercase();
    match s.as_str() {
        "left" | "top" => return Ok(Position::Percent(0.0)),
        "center" => return Ok(Position::Percent(50.0)),
        "right" | "bottom" => return Ok(Position::Percent(100.0)),
        _ => {}
    }
    if let Some(v) = s.strip_suffix('%').and_then(number) {
        return Ok(Position::Percent(v));
    }
    length(&s).map(Position::Px)
}

/// Seconds, from `s` or `ms`.
fn time(s: &str) -> Result<f32, String> {
    let s = s.trim().to_ascii_lowercase();
    if let Some(v) = s.strip_suffix("ms").and_then(number) {
        return Ok(v / 1000.0);
    }
    if let Some(v) = s.strip_suffix('s').and_then(number) {
        return Ok(v);
    }
    Err(format!("expected a time in s or ms, got {s:?}"))
}

/// Radians, from `deg`, `rad`, `grad` or `turn`.
fn angle(s: &str) -> Result<f32, String> {
    let s = s.trim().to_ascii_lowercase();
    for (unit, per) in [("deg", std::f32::consts::PI / 180.0), ("grad", std::f32::consts::PI / 200.0), ("rad", 1.0), ("turn", std::f32::consts::TAU)] {
        if let Some(v) = s.strip_suffix(unit).and_then(number) {
            return Ok(v * per);
        }
    }
    match number(&s) {
        Some(v) if v == 0.0 => Ok(0.0),
        _ => Err(format!("expected an angle, got {s:?}")),
    }
}

/// A CSS colour as straight sRGB components.
fn color(s: &str) -> Result<[f32; 4], String> {
    let parsed = vello::peniko::color::parse_color(s.trim()).map_err(|e| format!("{e} in colour {s:?}"))?;
    Ok(parsed.to_alpha_color::<vello::peniko::color::Srgb>().components)
}

fn progress(s: &str) -> Result<Progress, String> {
    let words: Vec<&str> = s.split_whitespace().collect();
    match words.as_slice() {
        [w, t] if w.eq_ignore_ascii_case("out") => Ok(Progress::Out(time(t)?)),
        [w, t] if w.eq_ignore_ascii_case("in") => Ok(Progress::In(time(t)?)),
        [v] => {
            let v = v.trim();
            if let Some(p) = v.strip_suffix('%').and_then(number) {
                return Ok(Progress::At(p / 100.0));
            }
            number(v).map(Progress::At).ok_or_else(|| format!("expected a progress, `in <time>` or `out <time>`, got {s:?}"))
        }
        _ => Err(format!("expected a progress, `in <time>` or `out <time>`, got {s:?}")),
    }
}

fn too_many(name: &str, args: &[&str], most: usize) -> Result<(), String> {
    if args.len() > most { Err(format!("{name}() takes at most {most} arguments, got {}", args.len())) } else { Ok(()) }
}

fn parse_ripple(args: &[&str]) -> Result<Ripple, String> {
    too_many("ripple", args, 5)?;
    let mut r = Ripple::default();
    if let Some(at) = args.first() {
        let parts: Vec<&str> = at.split_whitespace().collect();
        match parts.as_slice() {
            [x, y] => {
                r.x = position(x)?;
                r.y = position(y)?;
            }
            [both] => {
                r.x = position(both)?;
                r.y = r.x;
            }
            _ => return Err(format!("ripple()'s centre is <x> <y>, got {at:?}")),
        }
    }
    if let Some(a) = args.get(1) {
        r.amplitude = length(a)?;
    }
    if let Some(w) = args.get(2) {
        r.wavelength = length(w)?;
    }
    if let Some(v) = args.get(3) {
        r.speed = length(v)?;
    }
    if let Some(d) = args.get(4) {
        let mut words = d.split_whitespace();
        r.duration = time(words.next().unwrap_or(""))?;
        match words.next() {
            None => {}
            Some(w) if w.eq_ignore_ascii_case("infinite") => r.repeat = true,
            Some(w) => return Err(format!("ripple()'s duration takes `infinite`, got {w:?}")),
        }
    }
    if r.wavelength <= 0.0 || r.duration < 0.0 || r.speed < 0.0 {
        return Err("ripple() needs a positive wavelength and a non-negative speed and duration".into());
    }
    Ok(r)
}

fn parse_glow(args: &[&str]) -> Result<Glow, String> {
    too_many("glow", args, 4)?;
    let mut g = Glow::default();
    if let Some(c) = args.first() {
        g.color = color(c)?;
    }
    if let Some(r) = args.get(1) {
        g.radius = length(r)?;
    }
    if let Some(s) = args.get(2) {
        g.strength = number(s).filter(|v| *v >= 0.0).ok_or_else(|| format!("glow()'s strength is a number, got {s:?}"))?;
    }
    if let Some(p) = args.get(3) {
        g.period = if p.trim().eq_ignore_ascii_case("none") { 0.0 } else { time(p)? };
    }
    if g.radius < 0.0 || g.period < 0.0 {
        return Err("glow() needs a non-negative radius and period".into());
    }
    Ok(g)
}

fn parse_dissolve(args: &[&str]) -> Result<Transition, String> {
    too_many("dissolve", args, 4)?;
    let progress = args.first().map_or(Ok(Progress::At(0.0)), |p| progress(p))?;
    let (mut edge, mut edge_color, mut grain) = (0.08f32, [0.0f32; 4], 14.0f32);
    if let Some(e) = args.get(1) {
        edge = number(e).filter(|v| *v >= 0.0).ok_or_else(|| format!("dissolve()'s edge is a number, got {e:?}"))?;
    }
    if let Some(c) = args.get(2) {
        edge_color = color(c)?;
    }
    if let Some(g) = args.get(3) {
        grain = length(g)?;
        if grain <= 0.0 {
            return Err("dissolve()'s grain must be positive".into());
        }
    }
    Ok(Transition { progress, kind: TransitionKind::Dissolve { edge, edge_color, grain } })
}

fn parse_wipe(args: &[&str]) -> Result<Transition, String> {
    too_many("wipe", args, 3)?;
    let progress = args.first().map_or(Ok(Progress::At(0.0)), |p| progress(p))?;
    let (mut angle_rad, mut softness) = (std::f32::consts::FRAC_PI_2, 24.0f32);
    if let Some(a) = args.get(1) {
        angle_rad = angle(a)?;
    }
    if let Some(s) = args.get(2) {
        softness = length(s)?;
        if softness < 0.0 {
            return Err("wipe()'s softness must not be negative".into());
        }
    }
    Ok(Transition { progress, kind: TransitionKind::Wipe { angle: angle_rad, softness } })
}

// ---- the GPU pass ---------------------------------------------------------------------------------------------------

/// The composite's whole shader: layer_effects.wgsl with the edge motifs (layer_motifs.wgsl, and layer_materials.wgsl's
/// from an embedder's materials) after it.
const SHADER: &str = concat!(include_str!("layer_effects.wgsl"), "\n", include_str!("layer_motifs.wgsl"), "\n", include_str!("layer_materials.wgsl"));
const EFFECTS_SHADER: &str = include_str!("layer_effects.wgsl");

/// The quick pass's shader: layer_effects.wgsl without its second round (the lines from each `// [full]` to the next
/// `// [/full]`) and without the motifs. Its pipeline compiles in a fraction of the whole one's time (DX12: 35-60
/// against 130-300 ms), so the first round's effects draw a few frames after a window opens.
pub fn quick_shader() -> String {
    let mut out = String::with_capacity(EFFECTS_SHADER.len());
    let mut skipping = false;
    for line in EFFECTS_SHADER.lines() {
        let t = line.trim_start();
        if t.starts_with("// [full]") {
            skipping = true;
        } else if t.starts_with("// [/full]") {
            skipping = false;
        } else if !skipping {
            out.push_str(line);
            out.push('\n');
        }
    }
    out
}
const GLOW_SHADER: &str = include_str!("layer_glow.wgsl");
const FIELD_SHADER: &str = include_str!("layer_field.wgsl");

/// Uniforms at this stride, for dynamic offsets (a multiple of 256 holding [`FxUniforms`]).
const STRIDE: u64 = 768;

/// Field passes' uniforms at this stride.
const FIELD_STRIDE: u64 = 256;

/// The shader's `Fx` (36 vec4s, 576 bytes): its layout, field for field.
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct FxUniforms {
    sizes: [f32; 4],
    m: [f32; 4],
    t: [f32; 4],
    outset: [f32; 4],
    ripple: [f32; 4],
    ripple2: [f32; 4],
    glow: [f32; 4],
    glow2: [f32; 4],
    trans: [f32; 4],
    trans2: [f32; 4],
    edge: [f32; 4],
    area: [f32; 4],
    clip: [f32; 4],
    pointer: [f32; 4],
    liquid: [f32; 4],
    liquid2: [f32; 4],
    liquid_color: [f32; 4],
    drain_color: [f32; 4],
    hits: [[f32; 4]; MAX_HITS],
    shock: [f32; 4],
    rune: [f32; 4],
    rune2: [f32; 4],
    rune_color: [f32; 4],
    relief: [f32; 4],
    relief2: [f32; 4],
    relief_color: [f32; 4],
    foil: [f32; 4],
    foil2: [f32; 4],
    theme: [f32; 4],
    theme2: [f32; 4],
    theme_c1: [f32; 4],
    theme_c2: [f32; 4],
    field: [f32; 4],
}

const _: () = assert!(std::mem::size_of::<FxUniforms>() == 576 && (std::mem::size_of::<FxUniforms>() as u64) <= STRIDE);

/// The distance field passes' parameters (layer_field.wgsl's `Field`).
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct FieldUniforms {
    mode: [i32; 4],
    sizes: [i32; 4],
}

/// The glow shader's parameters.
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct GlowUniforms {
    /// Layer texels per mask texel (1 or 2: read as the average of a block when reading the layer), horizontal (1) or
    /// vertical (0), source offset in layer texels (the pad when reading the layer, else 0), taps each side.
    mode: [i32; 4],
    /// The mask's width and height, the source's width and height.
    sizes: [i32; 4],
    /// sigma (mask texels), unused.
    blur: [f32; 4],
}

/// A pad from which the glow's mask is made at half resolution (each mask texel a 2x2 block of the layer's): a quarter
/// of the texels and half the taps, and a blur this wide hides the coarser grid.
const HALF_RES_PAD: u32 = 8;

/// A uniform buffer holding `bytes`, made for one composite: a composite on another thread prepared meanwhile (the
/// window's and the GPU thread's, a capture) never writes over what this one's commands read.
fn uniform_buffer(device: &wgpu::Device, label: &str, bytes: &[u8]) -> wgpu::Buffer {
    let size = bytes.len().max(16);
    let buffer = device.create_buffer(&wgpu::BufferDescriptor { label: Some(label), size: size as u64, usage: wgpu::BufferUsages::UNIFORM, mapped_at_creation: true });
    if let Ok(mut range) = buffer.slice(..).get_mapped_range_mut() {
        let mut whole = bytes.to_vec();
        whole.resize(size, 0);
        range.copy_from_slice(&whole);
    }
    buffer.unmap();
    buffer
}

fn bytes_of<T: Copy>(v: &T) -> &[u8] {
    // SAFETY: only called with the repr(C) uniform structs above, which are f32 and i32 fields with no padding.
    unsafe { std::slice::from_raw_parts((v as *const T).cast::<u8>(), std::mem::size_of::<T>()) }
}

/// One effected layer drawn into the composite.
#[derive(Clone, Copy)]
pub struct EffectDraw<'a> {
    /// A stable identity for the layer (its element), keying its cached glow mask: one draw per key in a frame.
    pub key: u64,
    /// The layer's texture: straight RGBA8 (Vello's), with TEXTURE_BINDING.
    pub layer: &'a wgpu::Texture,
    /// Changes whenever the layer's texture is repainted: its glow mask is rebuilt.
    pub content_version: u64,
    /// The layer's texel space into the target's pixels, as an affine `[a, b, c, d, e, f]`: x' = a x + c y + e,
    /// y' = b x + d y + f. A layer painted 1:1 at (x, y) is `[1, 0, 0, 1, x, y]`.
    pub transform: [f32; 6],
    pub opacity: f32,
    /// Texels per CSS px (the effects' lengths are CSS px): the scale the layer was painted at.
    pub scale: f32,
    /// Seconds since the effect's clock started ([`ElementEffect::elapsed`]).
    pub time: f32,
    pub effects: &'a EffectList,
    /// The element's inputs at this composite's time: eased values, events, the pointer, the root's settings
    /// ([`Inputs::at`]).
    pub inputs: FrameInputs,
    /// The element's border box in the layer's texels (x0, y0, x1, y1): where a ripple's centre and a wipe's run are
    /// measured from. None: the texture's whole extent (a texture holding the border box and nothing past it).
    pub bounds: Option<[f32; 4]>,
    /// The target rect (x0, y0, x1, y1 px) the layers around it clip it to, a pixel covered as much as the rect covers
    /// it (a fractional edge antialiased, as the window's plain layer composite does). None: the whole target.
    pub clip: Option<[f32; 4]>,
}

/// A draw made ready by [`LayerEffects::prepare`].
pub struct PreparedDraw {
    group: wgpu::BindGroup,
    offset: u32,
    /// Drawn with the whole shader (else the quick one).
    full: bool,
}

/// A layer's distance field (layer_field.wgsl), made at half its resolution when its texture changes.
struct Field {
    version: u64,
    layer: wgpu::Texture,
    size: (u32, u32),
    seeds: [wgpu::Texture; 2],
    field: wgpu::Texture,
    last_used: u64,
}

struct GlowMask {
    version: u64,
    pad: u32,
    /// Layer texels per mask texel.
    down: u32,
    size: (u32, u32),
    layer_size: (u32, u32),
    /// The layer the mask was made from: another texture under the same key rebuilds it.
    layer: wgpu::Texture,
    mask: wgpu::Texture,
    scratch: wgpu::Texture,
    last_used: u64,
}

/// The effect pass on one device, for targets of one format.
pub struct LayerEffects {
    format: wgpu::TextureFormat,
    /// The quick shader's pipeline ([`quick_shader`]): a layer with the first round's effects alone.
    quick: wgpu::RenderPipeline,
    /// The second round's parts, once built and added ([`Self::add_full`]).
    full: Option<Full>,
    layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    /// Bound where a draw has no glow.
    blank: wgpu::TextureView,
    glow_pipeline: wgpu::ComputePipeline,
    glow_layout: wgpu::BindGroupLayout,
    masks: HashMap<u64, GlowMask>,
    fields: HashMap<u64, Field>,
    /// Bound where a draw reads no field.
    blank_field: wgpu::TextureView,
    /// Bound where there are no materials.
    blank_materials: wgpu::TextureView,
    /// Repeating, linear: the noise tiles.
    wrap: wgpu::Sampler,
    /// The uniforms' buffers, one per prepare in turn ([`RING`]), and each one's generation (it moves when the buffer is
    /// made again, larger).
    ring: Vec<(Option<wgpu::Buffer>, u64)>,
    slot: usize,
    /// Each layer's bind group for each ring buffer, kept while its texture, mask and buffer stay the same: made each
    /// frame they cost about 25 us a layer in a window whose GPU thread submits too.
    groups: HashMap<(u64, usize), CachedGroup>,
    frame: u64,
    /// Glow masks built since this was last taken (profiling).
    pub masks_built: u64,
    /// Bind groups made since this was last taken (profiling).
    pub groups_made: u64,
    /// Distance fields built since this was last taken (profiling).
    pub fields_built: u64,
}

/// How many uniform buffers a pass turns through: a composite prepared then submitted after up to two others were
/// prepared (the window's, the GPU thread's, a capture) still reads its own uniforms.
const RING: usize = 3;

/// The pass's second round, made on any thread by [`LayerEffects::full_parts`]: the whole shader's pipeline (every
/// family, the motifs included), the distance field's compute pipelines and the shared textures' texels.
pub struct FullParts {
    format: wgpu::TextureFormat,
    pipeline: wgpu::RenderPipeline,
    field_pipelines: [wgpu::ComputePipeline; 3],
    field_layout: wgpu::BindGroupLayout,
    data: assets::AssetData,
}

impl FullParts {
    /// The target format they were built for.
    pub fn format(&self) -> wgpu::TextureFormat {
        self.format
    }
}

struct Full {
    pipeline: wgpu::RenderPipeline,
    field_pipelines: [wgpu::ComputePipeline; 3],
    field_layout: wgpu::BindGroupLayout,
    /// The textures' texels until the first prepare uploads them (it has the queue).
    data: Option<assets::AssetData>,
    assets: Option<assets::Assets>,
}

struct CachedGroup {
    layer: wgpu::Texture,
    mask: Option<wgpu::Texture>,
    field: Option<wgpu::Texture>,
    /// Made with the shared textures bound (a draw of the whole shader), or blanks in their place.
    full: bool,
    generation: u64,
    group: wgpu::BindGroup,
    last_used: u64,
}

/// The composite's bind group layout (layer_effects.wgsl's ten bindings), the same for the quick and the whole shader.
fn effect_layout(device: &wgpu::Device) -> wgpu::BindGroupLayout {
    let texture = |binding, filterable| wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
        count: None,
    };
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("layer effects"),
        entries: &[
            wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: true, min_binding_size: wgpu::BufferSize::new(std::mem::size_of::<FxUniforms>() as u64) },
                count: None,
            },
            texture(1, true),
            texture(2, true),
            wgpu::BindGroupLayoutEntry { binding: 3, visibility: wgpu::ShaderStages::FRAGMENT, ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering), count: None },
            texture(4, true),
            texture(5, true),
            texture(6, true),
            wgpu::BindGroupLayoutEntry { binding: 7, visibility: wgpu::ShaderStages::FRAGMENT, ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering), count: None },
            texture(8, true),
            wgpu::BindGroupLayoutEntry {
                binding: 9,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: true }, view_dimension: wgpu::TextureViewDimension::D2Array, multisampled: false },
                count: None,
            },
        ],
    })
}

/// The composite's render pipeline for `source` (the quick or the whole shader), blending straight-alpha "over".
fn composite_pipeline(device: &wgpu::Device, format: wgpu::TextureFormat, layout: &wgpu::BindGroupLayout, label: &str, source: &str) -> wgpu::RenderPipeline {
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some(label), source: wgpu::ShaderSource::Wgsl(source.into()) });
    let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: Some(label), bind_group_layouts: &[Some(layout)], immediate_size: 0 });
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(label),
        layout: Some(&pipeline_layout),
        vertex: wgpu::VertexState { module: &module, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
        fragment: Some(wgpu::FragmentState {
            module: &module,
            entry_point: Some("fs"),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState { format, blend: Some(wgpu::BlendState::ALPHA_BLENDING), write_mask: wgpu::ColorWrites::ALL })],
        }),
        primitive: Default::default(),
        depth_stencil: None,
        multisample: Default::default(),
        multiview_mask: None,
        cache: None,
    })
}

impl LayerEffects {
    /// The whole pass on `device`, drawing into targets of `format` (the window's composite format): the quick and the
    /// whole shader, built here (hundreds of ms on DX12; [`Self::new_quick`] and [`Self::full_parts`] split it).
    pub fn new(device: &wgpu::Device, format: wgpu::TextureFormat) -> LayerEffects {
        let mut fx = LayerEffects::new_quick(device, format);
        fx.add_full(LayerEffects::full_parts(device, format));
        fx
    }

    /// The pass with the quick shader alone: the first round's effects (ripple, glow, dissolve, wipe) draw at once; a
    /// layer with a second-round family waits for [`Self::add_full`] (the caller draws it plain meanwhile, see
    /// [`EffectList::needs_full`]).
    pub fn new_quick(device: &wgpu::Device, format: wgpu::TextureFormat) -> LayerEffects {
        let layout = effect_layout(device);
        let quick = composite_pipeline(device, format, &layout, "layer effects (quick)", &quick_shader());
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor { label: Some("layer effects"), mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, ..Default::default() });
        let blank_texture = |label, format| {
            device
                .create_texture(&wgpu::TextureDescriptor {
                    label: Some(label),
                    size: wgpu::Extent3d { width: 1, height: 1, depth_or_array_layers: 1 },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format,
                    usage: wgpu::TextureUsages::TEXTURE_BINDING,
                    view_formats: &[],
                })
        };
        let blank_one = blank_texture("layer effects blank", wgpu::TextureFormat::Rgba8Unorm);
        let blank = blank_one.create_view(&Default::default());
        let blank_materials = materials::array_view(&blank_one);
        let blank_field = blank_texture("layer effects blank field", wgpu::TextureFormat::Rgba16Float).create_view(&Default::default());

        let glow_module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("layer glow"), source: wgpu::ShaderSource::Wgsl(GLOW_SHADER.into()) });
        let glow_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("layer glow"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::COMPUTE,
                    ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: false }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::COMPUTE,
                    ty: wgpu::BindingType::StorageTexture { access: wgpu::StorageTextureAccess::WriteOnly, format: wgpu::TextureFormat::Rgba8Unorm, view_dimension: wgpu::TextureViewDimension::D2 },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::COMPUTE,
                    ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: true, min_binding_size: wgpu::BufferSize::new(std::mem::size_of::<GlowUniforms>() as u64) },
                    count: None,
                },
            ],
        });
        let glow_pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: Some("layer glow"), bind_group_layouts: &[Some(&glow_layout)], immediate_size: 0 });
        let glow_pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
            label: Some("layer glow"),
            layout: Some(&glow_pipeline_layout),
            module: &glow_module,
            entry_point: Some("blur"),
            compilation_options: Default::default(),
            cache: None,
        });
        let wrap = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("layer effects wrap"),
            address_mode_u: wgpu::AddressMode::Repeat,
            address_mode_v: wgpu::AddressMode::Repeat,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            // The materials' smaller sizes; the noise has one.
            mipmap_filter: wgpu::MipmapFilterMode::Linear,
            ..Default::default()
        });
        LayerEffects {
            format,
            quick,
            full: None,
            layout,
            sampler,
            blank,
            glow_pipeline,
            glow_layout,
            fields: HashMap::new(),
            blank_field,
            blank_materials,
            wrap,
            masks: HashMap::new(),
            ring: (0..RING).map(|_| (None, 0)).collect(),
            slot: 0,
            groups: HashMap::new(),
            frame: 0,
            masks_built: 0,
            groups_made: 0,
            fields_built: 0,
        }
    }

    /// The second round's parts for a pass on `device` drawing into `format`: the whole shader's pipeline, the distance
    /// field's and the shared textures' texels. Slow (DX12: 200-400 ms, most of it the shader compiles) and needs no
    /// pass, so a window builds it on a thread of its own and hands it to [`Self::add_full`].
    pub fn full_parts(device: &wgpu::Device, format: wgpu::TextureFormat) -> FullParts {
        LayerEffects::full_parts_with(device, format, None)
    }

    /// [`Self::full_parts`] with an embedder's materials, which the motifs, a liquid bar and a blow's cracks then draw from.
    pub fn full_parts_with(device: &wgpu::Device, format: wgpu::TextureFormat, materials: Option<Materials>) -> FullParts {
        // The same entries as the quick pass's layout: wgpu takes equal layouts as one, so one bind group suits both.
        let layout = effect_layout(device);
        let pipeline = composite_pipeline(device, format, &layout, "layer effects", SHADER);
        let field_module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("layer field"), source: wgpu::ShaderSource::Wgsl(FIELD_SHADER.into()) });
        let compute_texture = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: false }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
            count: None,
        };
        let storage = |binding, format| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::COMPUTE,
            ty: wgpu::BindingType::StorageTexture { access: wgpu::StorageTextureAccess::WriteOnly, format, view_dimension: wgpu::TextureViewDimension::D2 },
            count: None,
        };
        let field_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("layer field"),
            entries: &[
                compute_texture(0),
                compute_texture(1),
                storage(2, wgpu::TextureFormat::Rgba32Float),
                storage(3, wgpu::TextureFormat::Rgba16Float),
                wgpu::BindGroupLayoutEntry {
                    binding: 4,
                    visibility: wgpu::ShaderStages::COMPUTE,
                    ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: true, min_binding_size: wgpu::BufferSize::new(std::mem::size_of::<FieldUniforms>() as u64) },
                    count: None,
                },
            ],
        });
        let field_pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: Some("layer field"), bind_group_layouts: &[Some(&field_layout)], immediate_size: 0 });
        let field_pipelines = ["seed", "flood", "resolve"].map(|entry| {
            device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label: Some("layer field"),
                layout: Some(&field_pipeline_layout),
                module: &field_module,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                cache: None,
            })
        });
        FullParts { format, pipeline, field_pipelines, field_layout, data: assets::AssetData::generate(materials) }
    }

    /// The second round's parts added (made by [`Self::full_parts`] for this pass's device and format; parts for another
    /// format are dropped): from the next prepare every family draws.
    pub fn add_full(&mut self, parts: FullParts) {
        if parts.format != self.format || self.full.is_some() {
            return;
        }
        self.full = Some(Full { pipeline: parts.pipeline, field_pipelines: parts.field_pipelines, field_layout: parts.field_layout, data: Some(parts.data), assets: None });
    }

    /// Whether the second round's parts are here: a layer whose effects [`EffectList::needs_full`] draws only then.
    pub fn has_full(&self) -> bool {
        self.full.is_some()
    }

    /// The format the pass draws into.
    pub fn format(&self) -> wgpu::TextureFormat {
        self.format
    }

    /// Writes the composite's uniforms into the next of its [`RING`] buffers (a composite prepared on another thread
    /// meanwhile writes another) and records into `encoder` the glow masks the draws need that are missing or stale
    /// (their layer repainted, resized or another texture, or the radius changed). A layer's bind group is kept for each
    /// ring buffer while its texture and mask stay the same. Call before the render pass that draws them begins, and
    /// submit it before [`RING`] more prepares; `target` is that pass's size in pixels. Masks and bind groups no draw
    /// used for a few seconds of frames are dropped.
    pub fn prepare(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, encoder: &mut wgpu::CommandEncoder, target: (u32, u32), draws: &[EffectDraw<'_>]) -> Vec<PreparedDraw> {
        self.frame += 1;
        let frame = self.frame;
        if draws.is_empty() {
            self.masks.retain(|_, m| frame - m.last_used < 240);
            return Vec::new();
        }
        if let Some(full) = self.full.as_mut()
            && full.assets.is_none()
        {
            full.assets = Some(full.data.take().unwrap_or_else(|| assets::AssetData::generate(None)).upload(device, queue));
        }
        let has_full = self.full.is_some();
        let has_materials = self.full.as_ref().and_then(|f| f.assets.as_ref()).is_some_and(|a| a.materials.is_some());
        // Which shader draws each: the whole one for a second-round family once it is here, else the quick one (which
        // reads none of the second round's uniforms).
        let uses_full: Vec<bool> = draws.iter().map(|d| has_full && d.effects.needs_full()).collect();
        let mut fx = Vec::with_capacity(draws.len());
        let mut glow_jobs: Vec<u64> = Vec::new();
        let mut field_jobs: Vec<u64> = Vec::new();
        for (d, &full) in draws.iter().zip(&uses_full) {
            let (w, h) = (d.layer.width(), d.layer.height());
            let area = d.bounds.unwrap_or([0.0, 0.0, w as f32, h as f32]);
            let s = d.effects.state_with(d.time, d.scale, area, &d.inputs);
            let mut u = FxUniforms {
                sizes: [target.0 as f32, target.1 as f32, w as f32, h as f32],
                m: [d.transform[0], d.transform[1], d.transform[2], d.transform[3]],
                t: [d.transform[4], d.transform[5], d.opacity.clamp(0.0, 1.0), if has_materials && full { 1.0 } else { 0.0 }],
                ripple: s.ripple,
                ripple2: [s.ripple_front, s.ripple_pin, s.time, 0.0],
                trans: s.transition,
                trans2: [s.direction[0], s.direction[1], s.direction[2], (d.key & 0xffff) as f32],
                edge: s.edge,
                area,
                clip: d.clip.unwrap_or([f32::MIN, f32::MIN, f32::MAX, f32::MAX]),
                pointer: s.pointer,
                liquid: s.liquid,
                liquid2: s.liquid2,
                liquid_color: s.liquid_color,
                drain_color: s.drain_color,
                hits: s.hits,
                shock: s.shock,
                rune: s.rune,
                rune2: s.rune2,
                rune_color: s.rune_color,
                relief: s.relief,
                relief2: s.relief2,
                relief_color: s.relief_color,
                foil: s.foil,
                foil2: s.foil2,
                theme: s.theme,
                theme2: s.theme2,
                theme_c1: s.theme_c1,
                theme_c2: s.theme_c2,
                ..Default::default()
            };
            if s.needs_field && full {
                let size = (w.div_ceil(2).max(1), h.div_ceil(2).max(1));
                let stale = self.fields.get(&d.key).is_none_or(|f| f.version != d.content_version || f.layer != *d.layer);
                if stale {
                    let fits = self.fields.get(&d.key).is_some_and(|f| f.size == size);
                    if !fits {
                        let make = |label, format, usage| {
                            device.create_texture(&wgpu::TextureDescriptor {
                                label: Some(label),
                                size: wgpu::Extent3d { width: size.0, height: size.1, depth_or_array_layers: 1 },
                                mip_level_count: 1,
                                sample_count: 1,
                                dimension: wgpu::TextureDimension::D2,
                                format,
                                usage,
                                view_formats: &[],
                            })
                        };
                        let seeds_usage = wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::TEXTURE_BINDING;
                        let seeds = [make("layer field seeds", wgpu::TextureFormat::Rgba32Float, seeds_usage), make("layer field seeds", wgpu::TextureFormat::Rgba32Float, seeds_usage)];
                        let field = make("layer field", wgpu::TextureFormat::Rgba16Float, wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::TEXTURE_BINDING);
                        self.fields.insert(d.key, Field { version: 0, layer: d.layer.clone(), size, seeds, field, last_used: frame });
                    }
                    let f = self.fields.get_mut(&d.key).unwrap();
                    (f.version, f.layer) = (d.content_version, d.layer.clone());
                    field_jobs.push(d.key);
                }
                let f = self.fields.get_mut(&d.key).unwrap();
                f.last_used = frame;
                u.field = [1.0, size.0 as f32, size.1 as f32, 2.0];
            }
            if s.glow[3] > 0.0 {
                let pad = s.glow_pad;
                let down = if pad >= HALF_RES_PAD { 2 } else { 1 };
                let size = ((w + 2 * pad).div_ceil(down), (h + 2 * pad).div_ceil(down));
                let stale = self.masks.get(&d.key).is_none_or(|m| m.version != d.content_version || m.pad != pad || m.layer_size != (w, h) || m.layer != *d.layer);
                if stale {
                    let fits = self.masks.get(&d.key).is_some_and(|m| m.size == size);
                    if !fits {
                        let make = |label| {
                            device.create_texture(&wgpu::TextureDescriptor {
                                label: Some(label),
                                size: wgpu::Extent3d { width: size.0, height: size.1, depth_or_array_layers: 1 },
                                mip_level_count: 1,
                                sample_count: 1,
                                dimension: wgpu::TextureDimension::D2,
                                format: wgpu::TextureFormat::Rgba8Unorm,
                                usage: wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::TEXTURE_BINDING,
                                view_formats: &[],
                            })
                        };
                        self.masks.insert(d.key, GlowMask { version: 0, pad, down, size, layer_size: (w, h), layer: d.layer.clone(), mask: make("layer glow mask"), scratch: make("layer glow scratch"), last_used: frame });
                    }
                    let m = self.masks.get_mut(&d.key).unwrap();
                    (m.version, m.pad, m.down, m.layer_size, m.layer) = (d.content_version, pad, down, (w, h), d.layer.clone());
                    glow_jobs.push(d.key);
                }
                let m = self.masks.get_mut(&d.key).unwrap();
                m.last_used = frame;
                u.glow = s.glow;
                // The mask's extent in layer texels: a layer texel p reads the mask at (p + pad) / extent.
                u.glow2 = [pad as f32, (size.0 * down) as f32, (size.1 * down) as f32, 0.0];
                u.outset = [pad as f32; 4];
            }
            fx.push(u);
        }
        self.masks.retain(|_, m| frame - m.last_used < 240);
        self.fields.retain(|_, f| frame - f.last_used < 240);
        if !glow_jobs.is_empty() {
            self.build_masks(device, encoder, &glow_jobs);
        }
        if !field_jobs.is_empty() {
            self.build_fields(device, encoder, &field_jobs);
        }

        let mut bytes = vec![0u8; STRIDE as usize * fx.len()];
        for (i, u) in fx.iter().enumerate() {
            let raw = bytes_of(u);
            bytes[i * STRIDE as usize..][..raw.len()].copy_from_slice(raw);
        }
        // This prepare's buffer in the ring, grown when it is too small (its bind groups then made again).
        self.slot = (self.slot + 1) % RING;
        let slot = self.slot;
        let fits = self.ring[slot].0.as_ref().is_some_and(|b| b.size() >= bytes.len() as u64);
        if !fits {
            let size = (bytes.len() as u64).next_power_of_two().max(STRIDE * 8);
            self.ring[slot] = (Some(device.create_buffer(&wgpu::BufferDescriptor { label: Some("layer effects"), size, usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false })), self.ring[slot].1 + 1);
        }
        let (buffer, generation) = (self.ring[slot].0.clone().expect("made above"), self.ring[slot].1);
        queue.write_buffer(&buffer, 0, &bytes);
        self.groups.retain(|_, g| frame - g.last_used < 240);

        draws
            .iter()
            .enumerate()
            .map(|(i, d)| {
                let mask = (fx[i].glow[3] > 0.0).then(|| self.masks[&d.key].mask.clone());
                let field = (fx[i].field[0] > 0.0).then(|| self.fields[&d.key].field.clone());
                let offset = (i as u64 * STRIDE) as u32;
                let full = uses_full[i];
                if let Some(cached) = self.groups.get_mut(&(d.key, slot))
                    && cached.layer == *d.layer
                    && cached.mask == mask
                    && cached.field == field
                    && cached.full == full
                    && cached.generation == generation
                {
                    cached.last_used = frame;
                    return PreparedDraw { group: cached.group.clone(), offset, full };
                }
                let layer_view = d.layer.create_view(&Default::default());
                let mask_view = mask.as_ref().map(|m| m.create_view(&Default::default()));
                let field_view = field.as_ref().map(|f| f.create_view(&Default::default()));
                // The shared textures for a draw of the whole shader; blanks for the quick one, which reads none.
                let shared = self.full.as_ref().and_then(|f| f.assets.as_ref()).filter(|_| full);
                let (noise, palette, glyphs) = shared.map_or((&self.blank, &self.blank, &self.blank), |a| (&a.noise, &a.palette, &a.glyphs));
                let tiles = shared.and_then(|a| a.materials.as_ref()).unwrap_or(&self.blank_materials);
                let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("layer effects"),
                    layout: &self.layout,
                    entries: &[
                        wgpu::BindGroupEntry {
                            binding: 0,
                            resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding { buffer: &buffer, offset: 0, size: wgpu::BufferSize::new(std::mem::size_of::<FxUniforms>() as u64) }),
                        },
                        wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&layer_view) },
                        wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::TextureView(mask_view.as_ref().unwrap_or(&self.blank)) },
                        wgpu::BindGroupEntry { binding: 3, resource: wgpu::BindingResource::Sampler(&self.sampler) },
                        wgpu::BindGroupEntry { binding: 4, resource: wgpu::BindingResource::TextureView(field_view.as_ref().unwrap_or(&self.blank_field)) },
                        wgpu::BindGroupEntry { binding: 5, resource: wgpu::BindingResource::TextureView(noise) },
                        wgpu::BindGroupEntry { binding: 6, resource: wgpu::BindingResource::TextureView(palette) },
                        wgpu::BindGroupEntry { binding: 7, resource: wgpu::BindingResource::Sampler(&self.wrap) },
                        wgpu::BindGroupEntry { binding: 8, resource: wgpu::BindingResource::TextureView(glyphs) },
                        wgpu::BindGroupEntry { binding: 9, resource: wgpu::BindingResource::TextureView(tiles) },
                    ],
                });
                self.groups_made += 1;
                self.groups.insert((d.key, slot), CachedGroup { layer: d.layer.clone(), mask, field, full, generation, group: group.clone(), last_used: frame });
                PreparedDraw { group, offset, full }
            })
            .collect()
    }

    /// Records each listed layer's distance field passes: the seeds from its alpha, the jump flood (steps from half the
    /// field's longer side down to 1, then 1 again), and the signed distances.
    fn build_fields(&mut self, device: &wgpu::Device, encoder: &mut wgpu::CommandEncoder, keys: &[u64]) {
        let Some(full) = self.full.as_ref() else { return };
        // Each job's passes: (pipeline, source seeds, written seeds, step).
        let mut passes: Vec<(u64, usize, usize, usize, i32)> = Vec::new();
        for &key in keys {
            let f = &self.fields[&key];
            let longest = f.size.0.max(f.size.1).max(1);
            passes.push((key, 0, 1, 0, 0));
            let mut cur = 0;
            let mut k = longest.next_power_of_two() as i32 / 2;
            let mut steps = Vec::new();
            while k >= 1 {
                steps.push(k);
                k /= 2;
            }
            steps.push(1);
            for k in steps {
                passes.push((key, 1, cur, 1 - cur, k));
                cur = 1 - cur;
            }
            passes.push((key, 2, cur, 1 - cur, 0));
        }
        let mut bytes = vec![0u8; FIELD_STRIDE as usize * passes.len()];
        for (i, &(key, pipeline, _, _, k)) in passes.iter().enumerate() {
            let f = &self.fields[&key];
            let u = FieldUniforms { mode: [pipeline as i32, k, f.layer.width() as i32, f.layer.height() as i32], sizes: [f.size.0 as i32, f.size.1 as i32, 0, 0] };
            let raw = bytes_of(&u);
            bytes[i * FIELD_STRIDE as usize..][..raw.len()].copy_from_slice(raw);
        }
        let buffer = &uniform_buffer(device, "layer field", &bytes);
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor { label: Some("layer field"), timestamp_writes: None });
        for (i, &(key, pipeline, from, to, _)) in passes.iter().enumerate() {
            let f = &self.fields[&key];
            let layer_view = f.layer.create_view(&Default::default());
            // The seed pass reads the layer and writes seeds 0 (seeds 1 bound, unread); a flood reads one and writes the
            // other; the resolve reads the last and writes the field (the other seeds bound, unwritten).
            let (src, dst) = if pipeline == 0 { (1, 0) } else { (from, to) };
            let src_view = f.seeds[src].create_view(&Default::default());
            let dst_view = f.seeds[dst].create_view(&Default::default());
            let field_view = f.field.create_view(&Default::default());
            let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("layer field"),
                layout: &full.field_layout,
                entries: &[
                    wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&layer_view) },
                    wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&src_view) },
                    wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::TextureView(&dst_view) },
                    wgpu::BindGroupEntry { binding: 3, resource: wgpu::BindingResource::TextureView(&field_view) },
                    wgpu::BindGroupEntry {
                        binding: 4,
                        resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding { buffer, offset: 0, size: wgpu::BufferSize::new(std::mem::size_of::<FieldUniforms>() as u64) }),
                    },
                ],
            });
            pass.set_pipeline(&full.field_pipelines[pipeline]);
            pass.set_bind_group(0, &group, &[(i as u64 * FIELD_STRIDE) as u32]);
            pass.dispatch_workgroups(f.size.0.div_ceil(8), f.size.1.div_ceil(8), 1);
        }
        self.fields_built += keys.len() as u64;
    }

    /// Records the two blur passes of each listed layer's glow mask: the layer's alpha across into the scratch texture,
    /// then down into the mask.
    fn build_masks(&mut self, device: &wgpu::Device, encoder: &mut wgpu::CommandEncoder, keys: &[u64]) {
        let count = keys.len() * 2;
        let mut bytes = vec![0u8; STRIDE as usize * count];
        // The bind groups are made after the parameters are written into the buffer they name.
        let mut pending = Vec::with_capacity(count);
        for (i, key) in keys.iter().enumerate() {
            let m = &self.masks[key];
            let (pad, down) = (m.pad as i32, m.down as i32);
            let taps = (pad + down - 1) / down;
            let sigma = (m.pad as f32 / 3.0 / m.down as f32).max(0.5);
            let sizes = [m.size.0 as i32, m.size.1 as i32, m.layer_size.0 as i32, m.layer_size.1 as i32];
            let across = GlowUniforms { mode: [down, 1, pad, taps], sizes, blur: [sigma, 0.0, 0.0, 0.0] };
            let vertical = GlowUniforms { mode: [1, 0, 0, taps], sizes: [sizes[0], sizes[1], sizes[0], sizes[1]], blur: [sigma, 0.0, 0.0, 0.0] };
            for (j, (u, src, dst)) in [(across, &m.layer, &m.scratch), (vertical, &m.scratch, &m.mask)].into_iter().enumerate() {
                let at = (i * 2 + j) * STRIDE as usize;
                let raw = bytes_of(&u);
                bytes[at..][..raw.len()].copy_from_slice(raw);
                pending.push((src.create_view(&Default::default()), dst.create_view(&Default::default()), at as u32, m.size));
            }
        }
        let buffer = &uniform_buffer(device, "layer glow", &bytes);
        let groups: Vec<(wgpu::BindGroup, u32, (u32, u32))> = pending
            .into_iter()
            .map(|(src_view, dst_view, at, size)| {
                let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: Some("layer glow"),
                    layout: &self.glow_layout,
                    entries: &[
                        wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&src_view) },
                        wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&dst_view) },
                        wgpu::BindGroupEntry {
                            binding: 2,
                            resource: wgpu::BindingResource::Buffer(wgpu::BufferBinding { buffer, offset: 0, size: wgpu::BufferSize::new(std::mem::size_of::<GlowUniforms>() as u64) }),
                        },
                    ],
                });
                (group, at, size)
            })
            .collect();
        let mut pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor { label: Some("layer glow"), timestamp_writes: None });
        pass.set_pipeline(&self.glow_pipeline);
        for (group, offset, size) in &groups {
            pass.set_bind_group(0, group, &[*offset]);
            pass.dispatch_workgroups(size.0.div_ceil(8), size.1.div_ceil(8), 1);
        }
        self.masks_built += keys.len() as u64;
    }

    /// Draws a prepared layer into the render pass (begun on a target of [`Self::format`], the size given to
    /// `prepare`). Sets the pass's pipeline, bind group and the whole target as its viewport.
    pub fn draw(&self, pass: &mut wgpu::RenderPass<'_>, draw: &PreparedDraw, target: (u32, u32)) {
        pass.set_viewport(0.0, 0.0, target.0 as f32, target.1 as f32, 0.0, 1.0);
        match self.full.as_ref().filter(|_| draw.full) {
            Some(full) => pass.set_pipeline(&full.pipeline),
            None => pass.set_pipeline(&self.quick),
        }
        pass.set_bind_group(0, &draw.group, &[draw.offset]);
        pass.draw(0..6, 0..1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_none_and_empty() {
        assert!(EffectList::parse("none").unwrap().is_empty());
        assert!(EffectList::parse("  ").unwrap().is_empty());
    }

    #[test]
    fn parses_ripple_defaults_and_arguments() {
        let l = EffectList::parse("ripple()").unwrap();
        assert_eq!(l.ripple, Some(Ripple::default()));
        let l = EffectList::parse("ripple(20% 30px, 8px, 40px, 300px, 1.5s infinite)").unwrap();
        let r = l.ripple.unwrap();
        assert_eq!((r.x, r.y), (Position::Percent(20.0), Position::Px(30.0)));
        assert_eq!((r.amplitude, r.wavelength, r.speed, r.duration, r.repeat), (8.0, 40.0, 300.0, 1.5, true));
        let r = EffectList::parse("RIPPLE(left top, 4px)").unwrap().ripple.unwrap();
        assert_eq!((r.x, r.y, r.amplitude, r.duration), (Position::Percent(0.0), Position::Percent(0.0), 4.0, 0.9));
    }

    #[test]
    fn parses_glow_colours() {
        let g = EffectList::parse("glow(#ff8000, 16px, 1.5, 2s)").unwrap().glow.unwrap();
        assert!((g.color[0] - 1.0).abs() < 1e-4 && (g.color[1] - 128.0 / 255.0).abs() < 1e-3 && g.color[2].abs() < 1e-4 && g.color[3] == 1.0);
        assert_eq!((g.radius, g.strength, g.period), (16.0, 1.5, 2.0));
        let g = EffectList::parse("glow(rgb(0 128 255 / 50%))").unwrap().glow.unwrap();
        assert!((g.color[3] - 0.5).abs() < 1e-4);
        let g = EffectList::parse("glow(gold, 8px)").unwrap().glow.unwrap();
        assert!(g.color[0] > 0.99 && g.radius == 8.0);
    }

    #[test]
    fn parses_transitions_and_lists() {
        let l = EffectList::parse("glow(white) dissolve(out 400ms, 0.1, orange, 10px)").unwrap();
        assert!(l.glow.is_some());
        let t = l.transition.unwrap();
        assert_eq!(t.progress, Progress::Out(0.4));
        assert!(matches!(t.kind, TransitionKind::Dissolve { edge, grain, .. } if edge == 0.1 && grain == 10.0));
        let t = EffectList::parse("wipe(0.25, 0.5turn, 8px)").unwrap().transition.unwrap();
        assert_eq!(t.progress, Progress::At(0.25));
        assert!(matches!(t.kind, TransitionKind::Wipe { angle, softness } if (angle - std::f32::consts::PI).abs() < 1e-5 && softness == 8.0));
        // The later of a family wins.
        let t = EffectList::parse("dissolve(0.5) wipe(in 1s)").unwrap().transition.unwrap();
        assert_eq!(t.progress, Progress::In(1.0));
        // Comments are dropped (a page's re-trigger counter).
        assert!(EffectList::parse("ripple(10px 10px) /* 7 */").unwrap().ripple.is_some());
    }

    #[test]
    fn refuses_what_it_cannot_read() {
        for bad in ["ripple(", "ripple(1em 2em)", "sparkle()", "glow(notacolor)", "wipe(out)", "ripple(1px 1px, 2px, 3px, 4px, 5s, 6)", "dissolve(0.5, -1)"] {
            assert!(EffectList::parse(bad).is_err(), "{bad} should not parse");
        }
    }

    #[test]
    fn zero_strength_is_identity() {
        for zero in ["ripple(50% 50%, 0px)", "glow(red, 0px)", "glow(red, 10px, 0)", "glow(transparent, 10px)", "dissolve(0)", "wipe(0)", "dissolve(in 1s)"] {
            let l = EffectList::parse(zero).unwrap();
            // `dissolve(in 1s)` is whole once its second has run.
            assert!(l.is_identity(1.0), "{zero} at 1 s should be the plain layer");
        }
        let ripple = EffectList::parse("ripple(50% 50%, 6px, 48px, 400px, 500ms)").unwrap();
        assert!(!ripple.is_identity(0.1));
        assert!(ripple.is_identity(0.5) && !ripple.animating(0.5) && ripple.animating(0.49));
        let looping = EffectList::parse("ripple(50% 50%, 6px, 48px, 400px, 500ms infinite)").unwrap();
        assert!(looping.animating(10.0));
    }

    #[test]
    fn state_scales_to_texels() {
        let l = EffectList::parse("ripple(25% 10px, 4px, 20px, 100px, 1s)").unwrap();
        let s = l.state(0.0, 2.0, [0.0, 0.0, 400.0, 200.0]);
        assert_eq!(s.ripple, [100.0, 20.0, 8.0, 40.0]);
        assert_eq!(s.ripple_front, 0.0);
        // Measured from the element's box where the texture holds more (a shadow, a margin).
        assert_eq!(l.state(0.0, 2.0, [30.0, 10.0, 430.0, 210.0]).ripple, [130.0, 30.0, 8.0, 40.0]);
        let s = l.state(0.5, 2.0, [0.0, 0.0, 400.0, 200.0]);
        assert_eq!(s.ripple[2], 2.0); // (1 - 0.5)^2 of 8 texels
        assert_eq!(s.ripple_front, 100.0);
        let w = EffectList::parse("wipe(0.5, 90deg, 0px)").unwrap().state(0.0, 1.0, [0.0, 0.0, 200.0, 100.0]);
        assert_eq!(w.transition[0], 2.0);
        assert!((w.direction[0] - 1.0).abs() < 1e-6 && w.direction[1].abs() < 1e-6 && (w.direction[2] - 200.0).abs() < 1e-3);
    }

    #[test]
    fn clock_restarts_on_new_text() {
        let mut e = ElementEffect::new("ripple()", 1.0).unwrap();
        assert!(!e.update("ripple()", 2.0));
        assert_eq!(e.elapsed(2.5), 1.5);
        assert!(e.update("ripple() /* 2 */", 3.0));
        assert_eq!(e.elapsed(3.5), 0.5);
        assert!(e.update("none", 4.0));
        assert!(e.effects.is_empty());
    }

    #[test]
    fn still_inputs_ask_for_no_frames() {
        // A relief lit from the pointer: it animates while the pointer's presence eases, not while the pointer rests
        // over it (a move asks for its own frame).
        let relief = EffectList::parse("relief(1, pointer)").unwrap();
        assert!(relief.follows_pointer());
        let mut e = ElementInputs::default();
        e.set_pointer(Some([20.0, 20.0]), true, 0.0);
        assert!(relief.animating_with(0.05, &e.inputs.at(0.05)));
        assert!(!relief.animating_with(2.0, &e.inputs.at(2.0)));
        e.set_pointer(Some([40.0, 20.0]), true, 2.0);
        assert!(!relief.animating_with(2.0, &e.inputs.at(2.0)));
        e.set_pointer(None, false, 3.0);
        assert!(relief.animating_with(3.05, &e.inputs.at(3.05)));
        assert!(!relief.animating_with(5.0, &e.inputs.at(5.0)));
        // A roused theme under reduced motion: while its level eases or a trigger's flash fades, and no longer.
        let theme = EffectList::parse("theme(ember, 14px)").unwrap();
        assert!(!theme.follows_pointer());
        let mut e = ElementInputs::default();
        e.inputs.root.reduced_motion = true;
        e.sync_values(Some("level 0.5"), 0.0);
        assert!(!theme.animating_with(1.0, &e.inputs.at(1.0)));
        e.sync_values(Some("level 0.9"), 1.0);
        assert!(theme.animating_with(1.05, &e.inputs.at(1.05)));
        assert!(!theme.animating_with(5.0, &e.inputs.at(5.0)));
        e.sync_triggers(Some("hit 1"), 5.0);
        assert!(theme.animating_with(5.05, &e.inputs.at(5.05)));
        assert!(!theme.animating_with(9.0, &e.inputs.at(9.0)));
        // With motion allowed its motif moves for good; a foil's sparkle too, and under reduced motion only while the
        // pointer's presence eases.
        e.inputs.root.reduced_motion = false;
        assert!(theme.animating_with(9.0, &e.inputs.at(9.0)));
        let foil = EffectList::parse("foil(2)").unwrap();
        assert!(foil.follows_pointer());
        assert!(foil.animating_with(9.0, &e.inputs.at(9.0)));
        e.inputs.root.reduced_motion = true;
        assert!(!foil.animating_with(9.0, &e.inputs.at(9.0)));
    }
}
