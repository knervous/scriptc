//! What an effect reacts to besides its own text: eased values, one-shot triggers, the pointer and the root's settings.
//!
//! ```text
//! --layer-effect-value:   <name> <number> [<time>] [, <name> <number> [<time>]]*
//! --layer-effect-trigger: <name> [<x> <y>] <seq> [, <name> [<x> <y>] <seq>]*
//! :root { --layer-effect-intensity: <number>; --layer-effect-motion: full | reduce; }
//! ```
//!
//! - **Values** ease toward their new number (exponentially, the time constant `<time>` or 180ms) and never restart the
//!   effect's clock, as a change of `--layer-effect` does. Effects read two names: `fill` (0..1, the liquid bar's level)
//!   and `level` (0..1, how roused a theme is). Other names are kept for later effects.
//! - **Triggers** are one-shot events. Each item names an event, an optional origin in the border box (px or %, as a
//!   ripple's centre) and a sequence number: an item fires when its `<seq>` changes, so a repeat at the same spot still
//!   fires (`hit 30% 60% 17`, then `hit 30% 60% 18`). `hit` starts a shockwave at its origin, `ready` starts a rune
//!   trace, and every trigger brightens a theme for a moment. An element seen for the first time fires what it holds.
//! - **The pointer** over the layer, in the border box's CSS px, and whether it is over the element: its presence eases
//!   in and back out (`relief(..., pointer)`, `foil`).
//! - **The root** (the document element) sets a global intensity for themes (`--layer-effect-intensity`, 1 by
//!   default, 0 turns them off) and `--layer-effect-motion: reduce`, which freezes every motif to a still frame of the
//!   same look and stills displacement (ripples, shockwaves, slosh).
//!
//! All three properties are read from computed custom properties, like `--layer-effect`; the value and trigger ones
//! inherit, so a container may set them for the effected elements inside it.

use std::collections::HashMap;

use super::{Position, number, position, time};

/// The custom properties read here (without their `--`).
pub const VALUE_PROPERTY: &str = "layer-effect-value";
pub const TRIGGER_PROPERTY: &str = "layer-effect-trigger";
pub const INTENSITY_PROPERTY: &str = "layer-effect-intensity";
pub const MOTION_PROPERTY: &str = "layer-effect-motion";

/// How many shockwaves a layer keeps at once (the oldest gives way).
pub const MAX_HITS: usize = 4;

/// A value's default easing time constant (seconds).
pub const EASE: f32 = 0.18;

/// How long a trigger's brightening of a theme lasts (its time constant, seconds).
const FLASH: f32 = 0.5;

/// A value easing toward a target: `target + (from - target) * exp(-(now - since) / tau)`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Eased {
    pub from: f32,
    pub target: f32,
    pub since: f64,
    pub tau: f32,
}

impl Eased {
    pub fn settled_at(value: f32) -> Eased {
        Eased { from: value, target: value, since: 0.0, tau: 0.0 }
    }

    pub fn at(&self, now: f64) -> f32 {
        let dt = (now - self.since).max(0.0) as f32;
        if self.tau <= 0.0 {
            return self.target;
        }
        self.target + (self.from - self.target) * (-dt / self.tau).exp()
    }

    /// Whether it is within a thousandth of its target.
    pub fn settled(&self, now: f64) -> bool {
        (self.at(now) - self.target).abs() < 1e-3
    }

    /// What it adds up to from its last change to `now`: the time gone by at this pace.
    pub fn sum(&self, now: f64) -> f32 {
        let dt = (now - self.since).max(0.0) as f32;
        let settling = if self.tau > 0.0 { (self.from - self.target) * self.tau * (1.0 - (-dt / self.tau).exp()) } else { 0.0 };
        self.target * dt + settling
    }

    /// Toward `target` from where it is at `now`.
    pub fn retarget(&mut self, target: f32, tau: f32, now: f64) {
        self.from = self.at(now);
        self.target = target;
        self.since = now;
        self.tau = tau;
    }
}

/// One item of `--layer-effect-value`.
#[derive(Clone, Debug, PartialEq)]
pub struct ValueItem {
    pub name: String,
    pub value: f32,
    pub tau: Option<f32>,
}

/// One item of `--layer-effect-trigger`.
#[derive(Clone, Debug, PartialEq)]
pub struct TriggerItem {
    pub name: String,
    pub at: Option<(Position, Position)>,
    pub seq: String,
}

fn items(text: &str) -> impl Iterator<Item = Vec<&str>> {
    text.split(',').map(|i| i.split_whitespace().collect::<Vec<&str>>()).filter(|w| !w.is_empty())
}

fn ident(s: &str) -> Result<String, String> {
    let ok = !s.is_empty() && s.chars().next().is_some_and(|c| c.is_ascii_alphabetic()) && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok { Ok(s.to_ascii_lowercase()) } else { Err(format!("expected a name, got {s:?}")) }
}

/// `--layer-effect-value`'s items; `none` or nothing is none.
pub fn parse_values(text: &str) -> Result<Vec<ValueItem>, String> {
    let text = text.trim();
    if text.is_empty() || text.eq_ignore_ascii_case("none") {
        return Ok(Vec::new());
    }
    items(text)
        .map(|w| match w.as_slice() {
            [n, v] => Ok(ValueItem { name: ident(n)?, value: number(v).ok_or_else(|| format!("expected a number, got {v:?}"))?, tau: None }),
            [n, v, t] => Ok(ValueItem { name: ident(n)?, value: number(v).ok_or_else(|| format!("expected a number, got {v:?}"))?, tau: Some(time(t)?) }),
            _ => Err(format!("a value is `<name> <number> [<time>]`, got {:?}", w.join(" "))),
        })
        .collect()
}

/// `--layer-effect-trigger`'s items; `none` or nothing is none.
pub fn parse_triggers(text: &str) -> Result<Vec<TriggerItem>, String> {
    let text = text.trim();
    if text.is_empty() || text.eq_ignore_ascii_case("none") {
        return Ok(Vec::new());
    }
    items(text)
        .map(|w| match w.as_slice() {
            [n, s] => Ok(TriggerItem { name: ident(n)?, at: None, seq: (*s).to_string() }),
            [n, x, y, s] => Ok(TriggerItem { name: ident(n)?, at: Some((position(x)?, position(y)?)), seq: (*s).to_string() }),
            _ => Err(format!("a trigger is `<name> [<x> <y>] <seq>`, got {:?}", w.join(" "))),
        })
        .collect()
}

/// The root's settings for every layer's effects.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RootSettings {
    /// Themes' strength multiplier: 0 turns them off.
    pub intensity: f32,
    pub reduced_motion: bool,
}

impl Default for RootSettings {
    fn default() -> RootSettings {
        RootSettings { intensity: 1.0, reduced_motion: false }
    }
}

impl RootSettings {
    /// From the root's `--layer-effect-intensity` and `--layer-effect-motion` texts (missing or unreadable: the default).
    pub fn parse(intensity: Option<&str>, motion: Option<&str>) -> RootSettings {
        let mut r = RootSettings::default();
        if let Some(v) = intensity.and_then(|t| number(t.trim())) {
            r.intensity = v.max(0.0);
        }
        if let Some(m) = motion {
            r.reduced_motion = m.trim().eq_ignore_ascii_case("reduce");
        }
        r
    }

    /// The document element's settings. The document must be resolved.
    pub fn of(doc: &blitz_dom::BaseDocument) -> RootSettings {
        let root = doc.root_element().id;
        RootSettings::parse(custom_property(doc, root, INTENSITY_PROPERTY).as_deref(), custom_property(doc, root, MOTION_PROPERTY).as_deref())
    }
}

/// `node`'s computed custom property `--<name>` (inherited or its own), as text.
pub fn custom_property(doc: &blitz_dom::BaseDocument, node: blitz_dom::NodeId, name: &str) -> Option<String> {
    let atom = blitz_dom::Atom::from(name);
    let styles = doc.get_node(node)?.primary_styles()?;
    let value = styles.custom_properties().get_for_cssom(&atom)?;
    Some(value.to_variable_value().css)
}

/// An element's inputs as they stand, plain data: what a composite on another thread evaluates at its own time
/// ([`Inputs::at`]).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Inputs {
    pub fill: Option<Eased>,
    pub level: Option<Eased>,
    /// The value `pace`: how fast the motif's own time runs (1 as the clock does, 0 held still), and that time at its last
    /// change. None: the effect's clock.
    pub pace: Option<(Eased, f32)>,
    /// The fill's level before its latest drop, and when it dropped.
    pub drain: Option<(f32, f64)>,
    /// How hard the latest change of the fill sloshed (0..1), and when.
    pub slosh: Option<(f32, f64)>,
    /// The latest `hit` triggers, oldest first: origin and when.
    pub hits: [Option<(Position, Position, f64)>; MAX_HITS],
    /// The latest `ready` trigger.
    pub ready: Option<f64>,
    /// The latest trigger of any name.
    pub flash: Option<f64>,
    /// The pointer in the border box (CSS px) while it is over the layer.
    pub pointer: Option<[f32; 2]>,
    pub presence: Eased,
    pub root: RootSettings,
}

impl Default for Inputs {
    fn default() -> Inputs {
        Inputs { fill: None, level: None, pace: None, drain: None, slosh: None, hits: [None; MAX_HITS], ready: None, flash: None, pointer: None, presence: Eased::settled_at(0.0), root: RootSettings::default() }
    }
}

/// An element's inputs evaluated at one time (seconds since each event), for [`super::EffectList::state_with`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FrameInputs {
    /// The fill eased, and its target.
    pub fill: Option<(f32, f32)>,
    pub level: f32,
    /// The motif's own time, where `pace` sets one, and whether it runs.
    pub time: Option<(f32, bool)>,
    /// The drain trail's top level and age.
    pub drain: Option<(f32, f32)>,
    pub slosh: Option<(f32, f32)>,
    pub hits: [Option<(Position, Position, f32)>; MAX_HITS],
    pub ready_age: Option<f32>,
    /// A theme's brightening from triggers now, 0..1.
    pub flash: f32,
    pub pointer: Option<[f32; 2]>,
    pub presence: f32,
    /// The pointer's presence still easing in or out.
    pub presence_easing: bool,
    /// `level` still easing toward its value.
    pub level_easing: bool,
    pub intensity: f32,
    pub reduced_motion: bool,
}

impl Default for FrameInputs {
    fn default() -> FrameInputs {
        Inputs::default().at(0.0)
    }
}

impl Inputs {
    pub fn at(&self, now: f64) -> FrameInputs {
        let age = |t: f64| (now - t).max(0.0) as f32;
        let mut hits = [None; MAX_HITS];
        for (h, slot) in self.hits.iter().zip(hits.iter_mut()) {
            *slot = h.map(|(x, y, t)| (x, y, age(t)));
        }
        FrameInputs {
            fill: self.fill.map(|f| (f.at(now).clamp(0.0, 1.0), f.target.clamp(0.0, 1.0))),
            level: self.level.map_or(0.0, |l| l.at(now).clamp(0.0, 1.0)),
            time: self.pace.map(|(pace, base)| (base + pace.sum(now), pace.target > 0.0 || !pace.settled(now))),
            drain: self.drain.map(|(from, t)| (from, age(t))),
            slosh: self.slosh.map(|(a, t)| (a, age(t))),
            hits,
            ready_age: self.ready.map(age),
            flash: self.flash.map_or(0.0, |t| (-age(t) / FLASH).exp()),
            pointer: self.pointer,
            presence: self.presence.at(now).clamp(0.0, 1.0),
            presence_easing: !self.presence.settled(now),
            level_easing: self.level.is_some_and(|l| !l.settled(now)),
            intensity: self.root.intensity,
            reduced_motion: self.root.reduced_motion,
        }
    }

    /// Whether anything here still moves at `now` (a value easing, a recent event, the pointer's presence easing).
    /// `horizon` is how long an event matters (the longest of the effects' durations).
    pub fn animating(&self, now: f64, horizon: f32) -> bool {
        let recent = |t: f64| ((now - t) as f32) < horizon.max(3.0 * FLASH);
        self.fill.is_some_and(|f| !f.settled(now))
            || self.level.is_some_and(|l| !l.settled(now))
            || !self.presence.settled(now)
            || self.drain.is_some_and(|(_, t)| recent(t))
            || self.slosh.is_some_and(|(_, t)| recent(t))
            || self.hits.iter().flatten().any(|(_, _, t)| recent(*t))
            || self.ready.is_some_and(recent)
            || self.flash.is_some_and(recent)
    }
}

/// How long (seconds) a drain trail counts as showing when the fill drops again: liquid()'s own time for one by default.
const DRAIN_SHOWS: f64 = 1.2;

/// Where a motif's own time starts (`pace`): the still frame reduced motion shows.
const PHASE: f32 = 1.7;

/// An element's inputs kept frame to frame: the texts last read and what they set.
#[derive(Clone, Debug, Default)]
pub struct ElementInputs {
    value_text: Option<String>,
    trigger_text: Option<String>,
    values: HashMap<String, Eased>,
    seqs: HashMap<String, String>,
    /// The motif's time gone by up to the last change of `pace`.
    phase: f32,
    pub inputs: Inputs,
}

impl ElementInputs {
    /// `--layer-effect-value` as it stands at `now`: a new number eases from where its value is (a drop of `fill`
    /// leaves a drain trail and sloshes; a rise sloshes).
    pub fn sync_values(&mut self, text: Option<&str>, now: f64) {
        if self.value_text.as_deref() == text {
            return;
        }
        self.value_text = text.map(str::to_string);
        let items = text.map(parse_values).transpose().unwrap_or_else(|e| {
            trace(&e);
            None
        });
        for item in items.unwrap_or_default() {
            let tau = item.tau.unwrap_or(EASE);
            match self.values.get_mut(&item.name) {
                Some(e) if e.target == item.value => {}
                Some(e) => {
                    let current = e.at(now);
                    if item.name == "fill" {
                        if item.value < current {
                            // The trail's top: where the level was, or the trail still showing above it.
                            let top = self.inputs.drain.filter(|(_, t)| now - t < DRAIN_SHOWS).map_or(current, |(from, _)| from.max(current));
                            self.inputs.drain = Some((top, now));
                        }
                        self.inputs.slosh = Some(((item.value - current).abs().min(0.25) * 4.0, now));
                    }
                    if item.name == "pace" {
                        self.phase += e.sum(now);
                    }
                    e.retarget(item.value, tau, now);
                }
                None => {
                    self.values.insert(item.name.clone(), Eased { since: now, ..Eased::settled_at(item.value) });
                }
            }
        }
        self.inputs.fill = self.values.get("fill").copied();
        self.inputs.level = self.values.get("level").copied();
        self.inputs.pace = self.values.get("pace").map(|p| (*p, PHASE + self.phase));
    }

    /// `--layer-effect-trigger` as it stands at `now`: each item whose sequence number changed fires.
    pub fn sync_triggers(&mut self, text: Option<&str>, now: f64) {
        if self.trigger_text.as_deref() == text {
            return;
        }
        self.trigger_text = text.map(str::to_string);
        let items = text.map(parse_triggers).transpose().unwrap_or_else(|e| {
            trace(&e);
            None
        });
        for item in items.unwrap_or_default() {
            if self.seqs.get(&item.name) == Some(&item.seq) {
                continue;
            }
            self.seqs.insert(item.name.clone(), item.seq.clone());
            self.inputs.flash = Some(now);
            match item.name.as_str() {
                "hit" => {
                    let (x, y) = item.at.unwrap_or((Position::Percent(50.0), Position::Percent(50.0)));
                    // The oldest gives way.
                    self.inputs.hits.rotate_left(1);
                    self.inputs.hits[MAX_HITS - 1] = Some((x, y, now));
                }
                "ready" => self.inputs.ready = Some(now),
                _ => {}
            }
        }
    }

    /// The pointer at `now`: where it is over the layer (border box CSS px), or None when it is away; `inside` when it
    /// is over the element itself.
    pub fn set_pointer(&mut self, at: Option<[f32; 2]>, inside: bool, now: f64) {
        self.inputs.pointer = at;
        let target = if inside && at.is_some() { 1.0 } else { 0.0 };
        if self.inputs.presence.target != target {
            self.inputs.presence.retarget(target, 0.15, now);
        }
    }
}

fn trace(e: &str) {
    if std::env::var_os("SCRIPTC_HOST_TRACE").is_some() {
        eprintln!("layer effect input: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_ease_without_restarting() {
        let mut e = ElementInputs::default();
        e.sync_values(Some("fill 0.8"), 0.0);
        assert_eq!(e.inputs.at(0.0).fill, Some((0.8, 0.8)));
        e.sync_values(Some("fill 0.4"), 1.0);
        let f = e.inputs.at(1.0).fill.unwrap();
        assert!((f.0 - 0.8).abs() < 1e-5 && f.1 == 0.4);
        // A time constant on.
        let half = e.inputs.at(1.0 + f64::from(EASE)).fill.unwrap().0;
        assert!((half - (0.4 + 0.4 * (-1.0f32).exp())).abs() < 1e-4);
        assert!(e.inputs.at(3.0).fill.unwrap().0 - 0.4 < 1e-3);
        // A drop leaves a drain trail from where the level was, and sloshes.
        let i = e.inputs.at(1.5);
        assert_eq!(i.drain.map(|d| d.0), Some(0.8));
        assert!(i.slosh.unwrap().0 > 0.9);
        // Named time constants, other names kept.
        e.sync_values(Some("fill 0.4, level 0.5 1s, rage 3"), 4.0);
        assert_eq!(e.inputs.at(4.0).level, 0.5);
        assert!(parse_values("fill").is_err() && parse_values("fill x").is_err());
    }

    #[test]
    fn triggers_fire_on_a_new_sequence() {
        let mut e = ElementInputs::default();
        e.sync_triggers(Some("hit 30% 60% 1"), 1.0);
        assert!(e.inputs.hits[MAX_HITS - 1].is_some());
        assert_eq!(e.inputs.flash, Some(1.0));
        // The same text again: nothing.
        e.sync_triggers(Some("hit 30% 60% 1"), 2.0);
        assert_eq!(e.inputs.flash, Some(1.0));
        // A repeat at the same spot fires.
        e.sync_triggers(Some("hit 30% 60% 2"), 3.0);
        assert_eq!(e.inputs.hits.iter().flatten().count(), 2);
        assert_eq!(e.inputs.hits[MAX_HITS - 1].unwrap().2, 3.0);
        // Up to MAX_HITS at once, the oldest giving way.
        for k in 3..10 {
            e.sync_triggers(Some(&format!("hit 10px 10px {k}")), f64::from(k));
        }
        assert_eq!(e.inputs.hits.iter().flatten().count(), MAX_HITS);
        assert_eq!(e.inputs.hits[0].unwrap().2, 6.0);
        // Several names, `ready` and others.
        e.sync_triggers(Some("hit 10px 10px 9, ready 1, chime 4"), 20.0);
        assert_eq!(e.inputs.ready, Some(20.0));
        assert_eq!(e.inputs.at(20.0).flash, 1.0);
        assert!(parse_triggers("hit 1px 2").is_err());
    }

    #[test]
    fn the_pointer_eases_in_and_out() {
        let mut e = ElementInputs::default();
        e.set_pointer(Some([10.0, 20.0]), true, 0.0);
        assert!(e.inputs.at(0.0).presence < 0.01 && e.inputs.at(1.0).presence > 0.99);
        e.set_pointer(None, false, 1.0);
        assert!(e.inputs.at(1.0).presence > 0.99 && e.inputs.at(2.0).presence < 0.01);
        assert!(e.inputs.animating(1.1, 0.0));
        assert!(!e.inputs.animating(4.0, 0.0));
    }

    #[test]
    fn root_settings() {
        assert_eq!(RootSettings::parse(Some(" 0 "), Some("reduce")), RootSettings { intensity: 0.0, reduced_motion: true });
        assert_eq!(RootSettings::parse(Some("abc"), None), RootSettings::default());
    }

    #[test]
    fn a_pace_runs_holds_and_goes_on_from_where_it_was() {
        let mut e = ElementInputs::default();
        let time = |e: &ElementInputs, now: f64| e.inputs.at(now).time.expect("a pace");
        e.sync_values(Some("pace 1"), 10.0);
        assert_eq!(time(&e, 10.0), (PHASE, true));
        assert!((time(&e, 12.0).0 - PHASE - 2.0).abs() < 1e-4);
        // Slowed to a stop: it coasts by the easing's time constant, then holds and asks for no frames.
        e.sync_values(Some("pace 0 100ms"), 12.0);
        assert!((time(&e, 12.0).0 - PHASE - 2.0).abs() < 1e-4 && time(&e, 12.05).1);
        let (held, running) = time(&e, 60.0);
        assert!((held - PHASE - 2.1).abs() < 1e-3 && !running);
        // Started again a long while later: from where it was.
        e.sync_values(Some("pace 0.5 0s"), 90.0);
        assert!((time(&e, 90.0).0 - held).abs() < 1e-3 && (time(&e, 92.0).0 - held - 1.0).abs() < 1e-3);
    }

    #[test]
    fn a_drain_trail_starts_from_the_last_level_once_the_one_before_is_gone() {
        let mut e = ElementInputs::default();
        e.sync_values(Some("fill 1"), 0.0);
        e.sync_values(Some("fill 0.9"), 1.0);
        assert!((e.inputs.drain.unwrap().0 - 1.0).abs() < 1e-3);
        // A second blow while the trail shows keeps its top; one long after does not.
        e.sync_values(Some("fill 0.8"), 1.5);
        assert!((e.inputs.drain.unwrap().0 - 1.0).abs() < 1e-3);
        e.sync_values(Some("fill 0.7"), 9.0);
        assert!((e.inputs.drain.unwrap().0 - 0.8).abs() < 1e-3);
    }
}
