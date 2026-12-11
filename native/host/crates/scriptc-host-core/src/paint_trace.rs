//! SCRIPTC_HOST_TRACE_PAINT (the macOS window): wall-clock times of what the window's user sees, to compare a program's
//! startup and input latency with another runtime's (a browser, an Electron app) from outside: when the window opened,
//! each frame presented, each input dispatched into the document, and each event SCRIPTC_HOST_INJECT posted. Lines on
//! stderr, the time in milliseconds since the Unix epoch, so a runner that noted when it started the process reads
//! startup from the same clock:
//!
//!   paint-trace: window <ms>                                      the window opened
//!   paint-trace: post <ms> <event>                                an injection posted to the window's event queue
//!   paint-trace: input <ms> <event>                               an event dispatched into the document
//!   paint-trace: handled <ms>                                     its dispatch returned (the page's listeners ran)
//!   paint-trace: idle <ms> on|off                                 the display link stopped (nothing due) or started
//!   paint-trace: released <ms> <bytes>                            the document painter's Vello pool dropped (still long)
//!   paint-trace: gpu-resident <ms> <why>                          the process put content on the GPU: the pool stays
//!   paint-trace: inject-from <ms>                                 SCRIPTC_HOST_INJECT_FROM's marker showed (timeline origin)
//!   paint-trace: frame <ms> <n> <paint|kept> <paint ms> <presented|offscreen> [after <ms>] [match <counts>]
//!
//! A frame line comes once the frame is submitted and handed to the display (or composed offscreen, the window
//! covered): `paint` when the document painted in it, `kept` when it did not change; `after` is the time since the
//! earliest input dispatched since the last frame (an input's latency to the frame that shows it).
//!
//! `=1` traces these. Any other value is also a list of CSS selectors with `;` between them: each frame line ends with
//! how many elements match each (`match 1,0`), so a runner finds the first frame in which the page showed something
//! (its first meaningful frame) or an action's result, the same condition a browser's runner checks in the page.

use std::cell::Cell;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

/// The switch's value: None (off), else the selectors whose matches each frame counts (none for `1`).
fn parse(value: Option<&str>) -> Option<Vec<String>> {
    match value.map(str::trim) {
        None | Some("") | Some("0") => None,
        Some("1") => Some(Vec::new()),
        Some(list) => Some(list.split(';').map(str::trim).filter(|s| !s.is_empty()).map(String::from).collect()),
    }
}

fn config() -> Option<&'static [String]> {
    static CONFIG: OnceLock<Option<Vec<String>>> = OnceLock::new();
    CONFIG.get_or_init(|| parse(std::env::var("SCRIPTC_HOST_TRACE_PAINT").ok().as_deref())).as_deref()
}

/// Whether SCRIPTC_HOST_TRACE_PAINT is on.
pub fn on() -> bool {
    config().is_some()
}

/// Milliseconds since the Unix epoch, the trace's clock (a runner's `Date.now()`).
fn unix_ms() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64() * 1000.0)
}

thread_local! {
    /// When the earliest input since the last frame was dispatched.
    static PENDING: Cell<Option<f64>> = const { Cell::new(None) };
}

/// The window opened.
pub fn window_opened() {
    if on() {
        eprintln!("paint-trace: window {:.3}", unix_ms());
    }
}

/// The window idled (its display link stopped, nothing due) or stopped idling.
pub fn idle(idling: bool) {
    if on() {
        eprintln!("paint-trace: idle {:.3} {}", unix_ms(), if idling { "on" } else { "off" });
    }
}

/// SCRIPTC_HOST_INJECT_FROM's marker showed: timed injections count from here.
pub fn inject_from() {
    if on() {
        eprintln!("paint-trace: inject-from {:.3}", unix_ms());
    }
}

/// The process became GPU-resident (window.rs `mark_gpu_resident`): why, once.
pub fn gpu_resident(why: &str) {
    if on() {
        eprintln!("paint-trace: gpu-resident {:.3} {why}", unix_ms());
    }
}

/// The document painter's Vello pool was dropped: how many bytes.
pub fn released(bytes: u64) {
    if on() {
        eprintln!("paint-trace: released {:.3} {bytes}", unix_ms());
    }
}

/// An injected event posted to the window's queue (`what`: how the injection names it).
pub fn posted(what: &str) {
    if on() {
        eprintln!("paint-trace: post {:.3} {what}", unix_ms());
    }
}

/// An event about to be dispatched into the document.
pub fn input(ev: &crate::dom::Input) {
    if on() {
        let at = unix_ms();
        PENDING.with(|p| {
            if p.get().is_none() {
                p.set(Some(at));
            }
        });
        eprintln!("paint-trace: input {at:.3} {}", describe(ev));
    }
}

/// The event `input` announced has been dispatched: its listeners and their microtasks ran.
pub fn handled() {
    if on() {
        eprintln!("paint-trace: handled {:.3}", unix_ms());
    }
}

/// A frame presented (or composed offscreen): its count, whether the document painted and how long that took.
/// `count` gives how many elements match a selector (the document's own query).
pub fn frame(n: u64, painted: bool, paint_ms: f64, presented: bool, count: impl FnMut(&str) -> usize) {
    let Some(selectors) = config() else { return };
    let at = unix_ms();
    let after = PENDING.with(|p| p.take()).map(|since| at - since);
    eprintln!("{}", frame_line(at, n, painted, paint_ms, presented, after, &selectors.iter().map(String::as_str).map(count).collect::<Vec<_>>()));
}

fn frame_line(at: f64, n: u64, painted: bool, paint_ms: f64, presented: bool, after: Option<f64>, counts: &[usize]) -> String {
    let mut line = format!("paint-trace: frame {at:.3} {n} {} {paint_ms:.2} {}", if painted { "paint" } else { "kept" }, if presented { "presented" } else { "offscreen" });
    if let Some(after) = after {
        line.push_str(&format!(" after {after:.2}"));
    }
    if !counts.is_empty() {
        line.push_str(&format!(" match {}", counts.iter().map(usize::to_string).collect::<Vec<_>>().join(",")));
    }
    line
}

/// An input event in a few words: `key down a`, `pointer up 120,40`.
fn describe(ev: &crate::dom::Input) -> String {
    use crate::dom::{Input, PointerKind};
    match ev {
        Input::Key { down, key, .. } => format!("key {} {key}", if *down { "down" } else { "up" }),
        Input::Pointer { kind, x, y, .. } => {
            let kind = match kind {
                PointerKind::Move => "move",
                PointerKind::Down => "down",
                PointerKind::Up => "up",
                PointerKind::Wheel { .. } => "wheel",
            };
            format!("pointer {kind} {x:.0},{y:.0}")
        }
        Input::Motion { .. } => "motion".into(),
        Input::LockLost => "lock-lost".into(),
        Input::Focus(on) => format!("focus {on}"),
        Input::Leave => "leave".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dom::{Input, Mods, PointerKind};

    #[test]
    fn the_value_names_selectors() {
        assert_eq!(parse(None), None);
        assert_eq!(parse(Some("0")), None);
        assert_eq!(parse(Some("")), None);
        assert_eq!(parse(Some("1")), Some(vec![]));
        assert_eq!(parse(Some("#root input; body.open ;")), Some(vec!["#root input".to_string(), "body.open".to_string()]));
    }

    #[test]
    fn frame_lines_carry_latency_and_counts() {
        assert_eq!(frame_line(1000.5, 3, true, 1.234, true, None, &[]), "paint-trace: frame 1000.500 3 paint 1.23 presented");
        assert_eq!(frame_line(1000.5, 4, false, 0.0, false, Some(16.666), &[1, 0]), "paint-trace: frame 1000.500 4 kept 0.00 offscreen after 16.67 match 1,0");
    }

    #[test]
    fn inputs_read_briefly() {
        let mods = Mods::default();
        assert_eq!(describe(&Input::Key { down: true, key: "a".into(), code: "KeyA".into(), mods, repeat: false }), "key down a");
        assert_eq!(describe(&Input::Pointer { kind: PointerKind::Up, x: 120.4, y: 40.0, button: 0, buttons: 0, mods, touch: None }), "pointer up 120,40");
    }
}
