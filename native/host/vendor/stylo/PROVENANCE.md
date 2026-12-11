# Stylo (vendored)

Source: crates.io `stylo` 0.22.0 (the version every native crate resolves), MPL-2.0. Copied unchanged from the
registry, then patched; native/Cargo.toml's `[patch.crates-io]` points the dependency here. This fork's changes are
marked `[fork]`; each is meant to go upstream:

- `background-clip: text` parses in Servo builds too (values/specified/background.rs), so `@supports
  (background-clip: text)` passes and blitz-paint clips the background to the element's glyphs.
- `mask-border-source`, `-slice`, `-width`, `-outset`, `-repeat`, `-mode` and the `mask-border` shorthand, with the
  `-webkit-mask-box-image*` aliases (properties/longhands.toml, shorthands.toml), using the border-image value types;
  blitz-paint draws them in its mask layer.
- `-webkit-focus-ring-color` is a system colour, the accent colour's value (values/specified/color.rs, device/servo.rs). Chrome takes
  it in `outline` only.
- `text-wrap` and `text-wrap-style` parse in Servo builds too (properties/longhands.toml, shorthands.toml, shorthands.rs); only
  the mode (`nowrap`) has an effect.
- `Animation::properties_changed` (servo/animation.rs): the properties a CSS animation changes, read-only, for an
  embedder deciding which elements its compositor animates (blitz-dom `composite_animated_elements`).
- `ComputedValues::guarantees_stacking_context` (servo/restyle_damage.rs): true for `will-change` naming transform,
  opacity, or a property that creates a stacking context on any box, which then creates one (CSS Will Change 1 §2); a
  change of it gives the damage that rebuilds stacking contexts (blitz-dom's paint tree).
- `ElementAnimationSet::update_animations_for_new_style` (servo/animation.rs): an element whose new style has
  `display: none` has every CSS animation canceled and none started, as browsers do (CSS Animations 1 §3); showing it
  again starts them afresh. Was: they ran on, a restyle and a repaint every frame for an element nobody sees (the pin
  animation-display-none).
- servo/animation.rs `update_animations_for_new_style`, `get_value_map_for_active_animations`: an animation canceled
  because its name left the style marks the set dirty, so `process_animations` cascades the element's style again
  without it in the same pass, and a canceled animation gives no values beside a running one. Was: the style computed
  in that pass kept the canceled animation's value, drawn and hit-tested until something else restyled the element (the
  pin animation-removed).
- invalidation/stylesheets.rs `invalidation_kind_for`: a stylesheet change reads an element snapshot's old classes and
  id only when the snapshot holds attributes. A snapshot taken for a state change alone (`:hover`, `:focus`) has none,
  and reading them unwrapped `None` in servo/selector_parser.rs `get_attr`: an app aborted when a page added a
  stylesheet between a pointer move and the next restyle (Monaco's peek view).
- servo/animation.rs `PropertyAnimation::css_from_to` and `Animation::css_keyframes`: a CSS transition's from and to
  values and a CSS animation's keyframes, serialized, read-only, for an embedder's Web Animations `getKeyframes()` on a
  CSSTransition or CSSAnimation (blitz-dom `css_animations`).
- servo/animation.rs `update_transitions_for_new_style`: a transition canceled since the last style (an embedder's Web
  Animations `cancel()` on a CSSTransition; Stylo's own cancels are cleared at the end of the pass that makes them) gives
  its end value to the before-change style, so the next style change does not start it again. Was: canceling one let the
  restyle see the old value against the new and start the same transition over.
