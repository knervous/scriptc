//! The second round of effect families: feedback (`liquid`, `shockwave`, `rune`), material (`relief`, `foil`) and themed
//! edge motifs (`theme`). Each is one function in `--layer-effect`, its arguments positional and optional from the end,
//! as the first round's. The values and events they react to come from `--layer-effect-value` and
//! `--layer-effect-trigger` (inputs.rs), not from this text, so a changing value or a fired event never restarts the
//! effect's clock.

use super::{angle, color, length, number, time, too_many};

/// Which way a bar fills.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FillAxis {
    /// Left to right (the default).
    Right,
    /// Bottom to top.
    Up,
}

/// `liquid(<color>, <slosh>, <drain-color>, <drain-time>, <right | up>)`: a bar whose fill is the value `fill` (0..1)
/// eased, with a moving meniscus, a slosh when the value changes and a drain trail over the amount just lost. The
/// element is the bar's track with its plain fill inside: what is past the eased level is read from the track's far
/// end, what is short of it from the fill's last column, so the bar eases in both directions.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Liquid {
    /// The meniscus' highlight (straight sRGB; alpha its strength).
    pub color: [f32; 4],
    /// CSS px the surface sways at a full change.
    pub slosh: f32,
    /// The drain trail's tint over the amount just lost.
    pub drain_color: [f32; 4],
    /// Seconds the trail takes to go; it is at full strength for the first half.
    pub drain_time: f32,
    pub axis: FillAxis,
}

impl Default for Liquid {
    fn default() -> Liquid {
        Liquid { color: [1.0, 1.0, 1.0, 0.7], slosh: 3.0, drain_color: [1.0, 1.0, 1.0, 0.55], drain_time: 1.2, axis: FillAxis::Right }
    }
}

/// `shockwave(<amplitude>, <wavelength>, <speed>, <duration>)`: a displacement ring from each `hit` trigger's origin,
/// up to [`super::MAX_HITS`] at once, each dying away.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shockwave {
    pub amplitude: f32,
    pub wavelength: f32,
    pub speed: f32,
    pub duration: f32,
}

impl Default for Shockwave {
    fn default() -> Shockwave {
        Shockwave { amplitude: 6.0, wavelength: 36.0, speed: 320.0, duration: 0.7 }
    }
}

/// `rune(<color>, <width>, <duration>, <inset>, <loop <period> | fade>)`: a bright line runs once around the element's real
/// silhouette (a contour of its distance field, `inset` px inside the edge) on each `ready` trigger; with `loop` it
/// runs continuously over a dimmer whole ring (a focus ring); with `fade` the whole contour lights at once and fades.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rune {
    pub color: [f32; 4],
    /// CSS px the line is wide.
    pub width: f32,
    /// Seconds for one trace.
    pub duration: f32,
    /// CSS px inside the edge the line runs.
    pub inset: f32,
    /// Seconds per lap of a continuous trace; 0: one trace per trigger.
    pub period: f32,
    /// The whole contour lit at once and fading, no lap.
    pub fade: bool,
}

impl Default for Rune {
    fn default() -> Rune {
        Rune { color: [1.0, 0.85, 0.45, 1.0], width: 2.0, duration: 1.2, inset: 3.0, period: 0.0, fade: false }
    }
}

/// Where a relief's light comes from.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Light {
    /// The pointer over the layer (a fixed light from the top left while it is away).
    Pointer,
    /// Radians, as a CSS angle: the direction the light comes from (0 from above, pi/2 from the right).
    Angle(f32),
}

/// `relief(<strength>, <light>, <color>, <specular>, <band>)`: the content's brightness as a height field, lit. A flat
/// region is left as it is; edges and gradients catch the light. With a band (px), only a band that wide inside the
/// element's silhouette is lit, as a theme's motif is (the distance field): a frame's trim and bevels, not the text or
/// icons further in. 0 (the default) lights the whole element.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Relief {
    pub strength: f32,
    pub light: Light,
    pub color: [f32; 4],
    pub specular: f32,
    pub band: f32,
}

impl Default for Relief {
    fn default() -> Relief {
        Relief { strength: 1.0, light: Light::Pointer, color: [1.0, 1.0, 1.0, 1.0], specular: 0.4, band: 0.0 }
    }
}

/// `foil(<tier>, <strength>)`: iridescence and sparkle on the content's bright parts, its angle from the pointer.
/// Tiers 1 to 4 run from a silver sheen to a full spectrum with dense sparkle.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Foil {
    pub tier: u32,
    pub strength: f32,
}

impl Default for Foil {
    fn default() -> Foil {
        Foil { tier: 2, strength: 1.0 }
    }
}

/// The edge motifs a theme draws in a band along the element's silhouette (never further in than the band, so text
/// inside the element's padding stays as it is).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Motif {
    /// Brushed steel relief with a glint sweep and sparks on events.
    Steel,
    /// Glowing cracks that pulse, hotter on events.
    Ember,
    /// A warm flickering light with drifting motes.
    Lantern,
    /// Drifting smoke with a shade that flickers through it.
    Smoke,
    /// Slow ripples on still water with a moving sheen.
    Water,
    // Made for an embedder's materials (layer_materials.wgsl); without them each draws as the nearest of the five.
    /// Riveted plates with hot seams.
    Iron,
    /// Leaded panes with a beam passing behind.
    Glass,
    /// Light through a moving canopy.
    Leaf,
    /// Moss that grows out as the element is roused.
    Moss,
    /// Streaks driven along the edge.
    Wind,
    /// Standing waves that ring.
    Song,
    /// Curtains of light with marks in them.
    Aurora,
    /// A slow brew with bubbles rising.
    Amber,
    /// Breaks into a void, their light split.
    Rift,
    /// A surveyor's lines with a pulse down them.
    Ley,
}

impl Motif {
    /// The shader's motif number (layer_motifs.wgsl).
    pub fn id(self) -> u32 {
        match self {
            Motif::Steel => 1,
            Motif::Ember => 2,
            Motif::Lantern => 3,
            Motif::Smoke => 4,
            Motif::Water => 5,
            Motif::Iron => 6,
            Motif::Glass => 7,
            Motif::Leaf => 8,
            Motif::Moss => 9,
            Motif::Wind => 10,
            Motif::Song => 11,
            Motif::Aurora => 12,
            Motif::Amber => 13,
            Motif::Rift => 14,
            Motif::Ley => 15,
        }
    }

    fn parse(s: &str) -> Result<Motif, String> {
        Ok(match s.trim().to_ascii_lowercase().as_str() {
            "steel" => Motif::Steel,
            "ember" => Motif::Ember,
            "lantern" => Motif::Lantern,
            "smoke" => Motif::Smoke,
            "water" => Motif::Water,
            "iron" => Motif::Iron,
            "glass" => Motif::Glass,
            "leaf" => Motif::Leaf,
            "moss" => Motif::Moss,
            "wind" => Motif::Wind,
            "song" => Motif::Song,
            "aurora" => Motif::Aurora,
            "amber" => Motif::Amber,
            "rift" => Motif::Rift,
            "ley" => Motif::Ley,
            other => return Err(format!("unknown motif {other:?} (steel, ember, lantern, smoke, water, iron, glass, leaf, moss, wind, song, aurora, amber, rift, ley)")),
        })
    }

    /// The motif's colours when the theme names none: its light and its dark.
    pub fn colors(self) -> ([f32; 4], [f32; 4]) {
        let c = |r: u8, g: u8, b: u8| [f32::from(r) / 255.0, f32::from(g) / 255.0, f32::from(b) / 255.0, 1.0];
        match self {
            Motif::Steel => (c(214, 222, 232), c(64, 72, 84)),
            Motif::Ember => (c(255, 120, 40), c(60, 10, 6)),
            Motif::Lantern => (c(255, 206, 120), c(255, 244, 210)),
            Motif::Smoke => (c(72, 40, 110), c(10, 6, 18)),
            Motif::Water => (c(120, 170, 200), c(230, 245, 255)),
            Motif::Iron => (c(255, 150, 70), c(52, 36, 28)),
            Motif::Glass => (c(255, 222, 140), c(120, 84, 30)),
            Motif::Leaf => (c(190, 230, 140), c(250, 255, 220)),
            Motif::Moss => (c(70, 120, 70), c(200, 240, 210)),
            Motif::Wind => (c(200, 220, 235), c(70, 90, 110)),
            Motif::Song => (c(230, 190, 90), c(255, 240, 190)),
            Motif::Aurora => (c(90, 220, 180), c(30, 20, 70)),
            Motif::Amber => (c(255, 180, 60), c(255, 230, 170)),
            Motif::Rift => (c(170, 120, 255), c(20, 10, 40)),
            Motif::Ley => (c(120, 200, 255), c(220, 240, 255)),
        }
    }
}

/// `theme(<motif>, <band>, <color1>, <color2>, <strength>, <saturation>, <size>)`: an edge motif in a band `band` px wide inside the
/// silhouette, calm at rest and brighter on events (any trigger) and with the value `level`; scaled by the root's
/// `--layer-effect-intensity` and frozen to a still frame by its `--layer-effect-motion: reduce`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Theme {
    pub motif: Motif,
    pub band: f32,
    pub color1: [f32; 4],
    pub color2: [f32; 4],
    pub strength: f32,
    /// A material's colour, 0 grey to 1 as it is.
    pub saturation: f32,
    /// A material's scale: under 1 for a small element.
    pub size: f32,
}

pub(super) fn parse_liquid(args: &[&str]) -> Result<Liquid, String> {
    too_many("liquid", args, 5)?;
    let mut l = Liquid::default();
    if let Some(c) = args.first() {
        l.color = color(c)?;
    }
    if let Some(s) = args.get(1) {
        l.slosh = length(s)?;
    }
    if let Some(c) = args.get(2) {
        l.drain_color = color(c)?;
    }
    if let Some(t) = args.get(3) {
        l.drain_time = time(t)?;
    }
    if let Some(a) = args.get(4) {
        l.axis = match a.trim().to_ascii_lowercase().as_str() {
            "right" => FillAxis::Right,
            "up" => FillAxis::Up,
            other => return Err(format!("liquid()'s axis is right or up, got {other:?}")),
        };
    }
    if l.slosh < 0.0 || l.drain_time < 0.0 {
        return Err("liquid() needs a non-negative slosh and drain time".into());
    }
    Ok(l)
}

pub(super) fn parse_shockwave(args: &[&str]) -> Result<Shockwave, String> {
    too_many("shockwave", args, 4)?;
    let mut s = Shockwave::default();
    if let Some(a) = args.first() {
        s.amplitude = length(a)?;
    }
    if let Some(w) = args.get(1) {
        s.wavelength = length(w)?;
    }
    if let Some(v) = args.get(2) {
        s.speed = length(v)?;
    }
    if let Some(d) = args.get(3) {
        s.duration = time(d)?;
    }
    if s.wavelength <= 0.0 || s.speed < 0.0 || s.duration < 0.0 {
        return Err("shockwave() needs a positive wavelength and a non-negative speed and duration".into());
    }
    Ok(s)
}

pub(super) fn parse_rune(args: &[&str]) -> Result<Rune, String> {
    too_many("rune", args, 5)?;
    let mut r = Rune::default();
    if let Some(c) = args.first() {
        r.color = color(c)?;
    }
    if let Some(w) = args.get(1) {
        r.width = length(w)?;
    }
    if let Some(d) = args.get(2) {
        r.duration = time(d)?;
    }
    if let Some(i) = args.get(3) {
        r.inset = length(i)?;
    }
    if let Some(l) = args.get(4) {
        let words: Vec<&str> = l.split_whitespace().collect();
        match words.as_slice() {
            [w, p] if w.eq_ignore_ascii_case("loop") => r.period = time(p)?,
            [w] if w.eq_ignore_ascii_case("fade") => r.fade = true,
            _ => return Err(format!("rune()'s fifth argument is `loop <period>` or `fade`, got {l:?}")),
        }
    }
    if r.width <= 0.0 || r.duration <= 0.0 || r.period < 0.0 {
        return Err("rune() needs a positive width and duration".into());
    }
    Ok(r)
}

pub(super) fn parse_relief(args: &[&str]) -> Result<Relief, String> {
    too_many("relief", args, 5)?;
    let mut r = Relief::default();
    if let Some(s) = args.first() {
        r.strength = number(s).filter(|v| *v >= 0.0).ok_or_else(|| format!("relief()'s strength is a number, got {s:?}"))?;
    }
    if let Some(l) = args.get(1) {
        r.light = if l.trim().eq_ignore_ascii_case("pointer") { Light::Pointer } else { Light::Angle(angle(l)?) };
    }
    if let Some(c) = args.get(2) {
        r.color = color(c)?;
    }
    if let Some(s) = args.get(3) {
        r.specular = number(s).filter(|v| *v >= 0.0).ok_or_else(|| format!("relief()'s specular is a number, got {s:?}"))?;
    }
    if let Some(b) = args.get(4) {
        r.band = length(b)?.max(0.0);
    }
    Ok(r)
}

pub(super) fn parse_foil(args: &[&str]) -> Result<Foil, String> {
    too_many("foil", args, 2)?;
    let mut f = Foil::default();
    if let Some(t) = args.first() {
        f.tier = number(t).filter(|v| (1.0..=4.0).contains(v) && v.fract() == 0.0).ok_or_else(|| format!("foil()'s tier is 1 to 4, got {t:?}"))? as u32;
    }
    if let Some(s) = args.get(1) {
        f.strength = number(s).filter(|v| *v >= 0.0).ok_or_else(|| format!("foil()'s strength is a number, got {s:?}"))?;
    }
    Ok(f)
}

pub(super) fn parse_theme(args: &[&str]) -> Result<Theme, String> {
    too_many("theme", args, 7)?;
    let motif = Motif::parse(args.first().ok_or("theme() needs a motif")?)?;
    let (c1, c2) = motif.colors();
    let mut t = Theme { motif, band: 14.0, color1: c1, color2: c2, strength: 1.0, saturation: 1.0, size: 1.0 };
    if let Some(b) = args.get(1) {
        t.band = length(b)?;
    }
    if let Some(c) = args.get(2) {
        t.color1 = color(c)?;
    }
    if let Some(c) = args.get(3) {
        t.color2 = color(c)?;
    }
    if let Some(s) = args.get(4) {
        t.strength = number(s).filter(|v| *v >= 0.0).ok_or_else(|| format!("theme()'s strength is a number, got {s:?}"))?;
    }
    for (at, name, slot) in [(5, "saturation", &mut t.saturation), (6, "size", &mut t.size)] {
        if let Some(v) = args.get(at) {
            *slot = number(v).filter(|v| *v >= 0.0).ok_or_else(|| format!("theme()'s {name} is a number, got {v:?}"))?;
        }
    }
    if t.band <= 0.0 || t.size <= 0.0 {
        return Err("theme() needs a positive band and size".into());
    }
    Ok(t)
}
