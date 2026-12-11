# Blitz (vendored)

Source: https://github.com/DioxusLabs/blitz at e72650a6e67941852fddf025295cfee30c39ea32
(the revision every native crate names), MIT OR Apache-2.0 (LICENSE-MIT,
LICENSE-APACHE). Only the packages the native workspace uses are here
(blitz-dom, blitz-html, blitz-net, blitz-paint, blitz-traits, stylo_taffy,
debug_timer, accesskit_xplat); the workspace manifest lists just those.
native/Cargo.toml's `[patch."https://github.com/DioxusLabs/blitz"]` points the
git dependency at these copies. vendor/blitz-vibey-script is a separate copy.

This fork's changes are marked `[fork]`; each is meant to go upstream:

- blitz-dom document.rs `apply_loaded_image`: a background or mask image arriving inserts paint damage on
  its element, as an `<img>` does; a host repainting by damage showed it only when something else did.
- blitz-dom document.rs: `layout.css.has-selector.enabled`, so Stylo parses `:has()`. Without it every
  rule using `:has()` was dropped (a splash hidden by `body:has(#root > *) #splash` never hid).
- blitz-dom mutator.rs `invalidate_relative_selector_anchors`: inserting or removing children under (or
  beside) an element Stylo flagged ANCHORS_RELATIVE_SELECTOR restyles the anchor's parent's subtree, so a
  `:has()` that depends on the change rematches. Was: only the changed parent's subtree restyled.
- blitz-net Cargo.toml: reqwest's `rustls` (the platform certificate verifier) on every
  platform, in place of `native-tls` (and `native-tls-vendored` on Android): no OpenSSL to
  cross-build for Android or Linux.
- blitz-dom mutator.rs: attribute changes invalidate as browsers do
  (`invalidate_attribute_change`): Stylo's snapshot invalidation decides which
  elements restyle and the restyle's style diff decides layout and paint;
  presentational attributes restyle the element itself; attributes that change
  content outside CSS relay it out; setting an attribute's current value, or
  removing an absent one, does nothing. Was: the element's and its parent's
  subtrees restyled and the element relaid out on every change.
- blitz-dom document.rs `snapshot_node_for_attr` (called by `invalidate_attribute_change`): the
  snapshot lists the changed attribute among its `changed_attrs`, which held only the attributes
  the element already had; an attribute being added was never looked up in Stylo's attribute
  dependencies, so `html[data-x] .y` did not restyle `.y` when `data-x` appeared.
- blitz-dom util.rs `set_svg_resource_loader`: an embedder's reader for an inline SVG's root-relative image hrefs, in
  place of `set_svg_resource_root`'s files (scriptc-host: files it carries in the executable, files it streams).
- blitz-dom document.rs `get_cursor_images`: the hovered node's `cursor` images (a url(), or an
  image-set()'s selected candidate with its resolution) and
  hotspots, for the host to make the cursor from (scriptc-host window_windows.rs).
- blitz-dom document.rs `css_animating`: whether a CSS animation or transition runs, without `is_animating`'s
  canvases (scriptc-host's macOS window repaints every frame while one runs, and not a static page with a canvas).
- blitz-dom layout/damage.rs: `invalidate_everything` (a full restyle and
  relayout on the next resolve), the reference blitz-profile --verify compares
  an incremental render with.
- blitz-dom layout/paint_damage.rs (+ fields in document.rs, calls in resolve.rs): paint
  damage. A host opts in with `track_paint_damage`; each resolve that changed anything
  compares every element's screen rectangle (border box grown by shadows, outlines and
  text shadows, through transforms and scroll offsets) with the last frame's, and
  `take_paint_damage` answers the regions to repaint (or the whole window: the first
  frame, a new viewport or scroll, a filtered element, most of the window).
- blitz-paint lib.rs/render.rs: `paint_scene_region` paints one region of the document
  into a region-sized target (render.rs `clip_origin` culls to it).
- blitz-dom layout/paint_damage.rs: `BLITZ_DAMAGE_TRACE=1` names each frame's damaged
  elements and why a frame went whole (debugging).
- blitz-paint render/box_shadow.rs (+ `NonUniformRoundedRectRadii::max`): an inset
  shadow's layer clips to the ring between the padding box and the interior where the
  shadow is under a thousandth of its colour (three standard deviations, the corner
  radius and 1.5 px in from the hole), so a renderer skips the interior's tiles. Output
  unchanged (at most 1 level on the render corpus, vello_cpu and Vello GPU); a panel-heavy page's
  GPU time on Vello at 2x 12.2 -> 9.1 ms.
- blitz-paint render/border_image.rs (+ blitz-dom `border_images`, `ImageType::BorderImage`): `border-image`
  (raster and gradient sources, slice with `fill`, width, outset, stretch/repeat/round/space), drawn in place of
  the border styles once ready.
- blitz-paint render/mask.rs (+ blitz-dom `mask_border_images`): `mask-border` / `-webkit-mask-box-image` (vendored
  stylo), the nine-slice image drawn into the mask layer.
- blitz-paint render/background.rs: `background-clip: text` (vendored stylo): the background composited SrcIn
  onto the element's glyphs.
- blitz-paint render.rs: `mix-blend-mode` (a layer blend); negative z-index descendants paint before the
  element's content (CSS 2 Appendix E); blitz-dom node.rs: mix-blend-mode and layout/paint containment make
  stacking contexts.
- blitz-paint text.rs: `text-overflow: ellipsis` on boxes that clip their inline overflow.
- blitz-dom assets/default.css, layout/construct.rs, layout/mod.rs, blitz-paint form_controls.rs: checkboxes and
  radios are `appearance: auto`; an author's `appearance: none` checkbox is laid out and painted as a box with its
  ::before/::after, and restyles once its checked state is known.
- blitz-dom stylo.rs `placeholder_style`, layout/mod.rs `layout_placeholder`, blitz-paint render.rs: an empty
  input shows its `placeholder` in the `::placeholder` style.
- blitz-dom node/element.rs `style_attribute_css`: the style attribute as scripts left it (a host's debug dump).
- blitz-dom caret.rs (+ `editing_caret` in document.rs, `damage_element` in layout/paint_damage.rs), blitz-paint
  render.rs `draw_inline_layout`: an embedder's editing caret (a contenteditable's, placed by its DOM selection as a
  boundary point) drawn in the inline root that lays its text out, 1 CSS px wide in `caret-color`; boundary points and
  inline-text byte offsets mapped both ways (`caret_inline_position`, `inline_boundary_at`) where white space is
  preserved.
- blitz-dom caret.rs `edit_text_input`, `text_input_pointer` (`TextInputPointer`): a text input's editor driven by an
  embedder that dispatches its own events (its key defaults, a press, a multi-click or a drag placing the selection),
  the caret kept in view and the input repainted after each change, as blitz's own keyboard and pointer handling do.
- blitz-dom node.rs `text_input_h_align_offset`, blitz-paint render.rs `draw_text_input_text`: a single-line input's
  text (and its caret and selection) placed by its `text-align` (its editor has no width, so parley aligned the line
  to itself and a centred input's text stood at the left).
- blitz-dom stylo.rs, document.rs `set_focus_within`, `set_focus_visible`: `:focus-within` (FOCUS_WITHIN kept on
  the focused element and its ancestors) and `:focus-visible` (FOCUSRING, set by an embedder's focus-visible
  heuristic) match.
- blitz-dom caret.rs `set_caret_blink_off` (+ `caret_blink_off` in document.rs), blitz-paint render.rs: the caret's
  blink phase, from the embedder's clock; neither the editing caret nor a text input's is drawn while it is off.
- blitz-dom caret.rs `set_selection_highlight`: an embedder's DOM selection painted as the text selection highlight
  (the inline roots it leaves and covers repainted).
- blitz-dom caret.rs `caret_moved` (`CaretMove`), `caret_on_cluster_boundary`: an editing caret moved by the layout
  (a line's ends, the line above or below) and grapheme cluster boundaries as the text is shaped.
- blitz-dom caret.rs `set_input_checked`: a checkbox's or radio's checkedness set by an embedder's activation
  (`:checked` restyled, the input repainted).
- blitz-dom node/text.rs `TextInputData::secret`, `set_masked`, `value`, `masked`, `MASK_CHAR`, layout/construct.rs:
  a password input keeps its value apart and its editor shows one U+2022 per character (laid out, painted and
  hit-tested masked); `set_text` updates both.
- blitz-dom tree.rs `dirty_generation`, node.rs (`mark_ancestors_dirty`, `mark_damaged`, `set_dirty_descendants` bump
  it), document.rs `needs_resolve`, resolve.rs: a resolve on an unchanged document returns at once. Everything that
  gives a resolve work bumps the tree's dirty generation or is pending state `needs_resolve` sees (snapshots, device
  and stylesheet changes, running CSS animations with a later clock, a scroll animation, queued construction or
  images, sub-documents); the resolve records the generation it consumed after its damage pass, so marks made later
  (box construction's own, a checkbox's `:checked` restyle, `refresh_hover`) give the next resolve work. Was: every
  resolve walked and remeasured the whole tree (0.5-1.4 ms on a heavy page, 7-8 forced resolves a frame).
- blitz-dom document.rs `animation_clock`, stylo.rs `resolve_stylist(now, tick)`: CSS animations and transitions
  tick only when a resolve's clock is later than the last tick's (time never runs backwards), so an embedder's frame
  clock ticks them once a frame however many forced layouts the frame makes.
- blitz-dom layout/paint_damage.rs: paint damage measured once per paint (`take_paint_damage`), not per resolve; the
  elements damaged by their own changes are noted during `propagate_damage_flags` (a bitset by slot), the per-element
  records are vectors by slot (no SipHash maps). A filter's damage reaches as far as it spreads the pixels (`blur`
  3 sigma, `drop-shadow` 3 sigma plus its offset, colour filters nothing), for the filtered element and its whole
  subtree. Was: a filtered element's own damage made the whole window damaged (a brightness filter on a bar,
  an animated icon), and a blurred element's children damaged only their own boxes.
- blitz-dom scrolling.rs `write_scroll_offset`: a scrolled element repaints (paint damage) and re-resolves hover.
- blitz-dom document.rs `set_native_surfaces`: a canvas becoming or ceasing to be an embedder's surface repaints.
- blitz-dom resolved_style.rs: without the writing-mode feature, `writing-mode` (a property Stylo then does not parse)
  resolves to `horizontal-tb`, how every box is laid out, rather than an empty string.
- blitz-dom layout/mod.rs `clip_control_overflow`: a text input's and a textarea's scrollable overflow is its padding
  box. The leaf's overflow was its measure (the available space, or 300px, whatever the control's own width), which a
  control with an explicit width reported as `scrollWidth` and as overflow into its ancestors; a browser reports none.
- blitz-dom document.rs `has_css_animations`: whether Stylo's animation set has a CSS animation or transition (not
  canceled) on an element or its subtree: an embedder's `Element.getAnimations` read side.
- blitz-paint render.rs and lib.rs `paint_element`: one element's subtree painted alone at the target's origin
  (HTML-in-Canvas's element image for `drawElementImageToTexture`).
- blitz-paint render.rs and lib.rs `paint_element_at`: `paint_element` at a position in a shared scene, clipped to its
  own box there, so several element images render as one scene (an atlas) and none paints into another's slot.
- blitz-dom node.rs `drawable_changes` and `mark_damaged`, document.rs `take_drawable_changes`: a drawable canvas notes
  which of its children each damage is under, for an embedder's `paint` event and its changedElements (HTML-in-Canvas).
  On a `content="drawable"` canvas without `layoutsubtree` it notes the nearest element with a `drawable` attribute
  above the damage instead, when there is one (node.rs `is_content_drawable_canvas`, `has_drawable_attr`).
- blitz-paint render.rs and lib.rs `set_canvas_image`, blitz-dom document.rs `repaint_node`: a `<canvas>` an embedder draws
  with its own GPU texture (an image registered with the embedder's Vello renderer). blitz-paint fills the canvas's
  content box with that image in the canvas's own place in paint order, so its opacity, clip, transform and what paints
  before and after it apply as to any replaced content. The embedder repaints the canvas when the texture's content
  changes.
- blitz-dom node.rs `is_drawable_canvas`, `hit_subtree`, document.rs `is_drawable_canvas`, `hit_subtree`, layout/mod.rs
  `layout_drawable_canvas`, mutator.rs, blitz-paint render.rs: HTML-in-Canvas's drawable canvas (a `<canvas>` with
  `layoutsubtree` or `content="drawable"`). It keeps its replaced size and lays its children out inside it by its
  `display`; it is the containing block of its absolute and fixed descendants and a stacking context; blitz-paint paints
  none of its descendants; the document's hit test stops at it, and an embedder tests a child's subtree at a point the
  page's geometry maps there. A change of either attribute redoes its layout and paint.
- blitz-paint render.rs: an element is culled by its boxes grown by its ink (shadows, outline, filter spread), and a
  filtered element's descendants by a clip grown by its filter's spread, so a region repaint beside them still draws
  what reaches into it.
- blitz-dom util.rs `FONT_DB`: every system font file mapped once and its faces shared (an inline SVG's `<text>` became
  outlines through a face opened and mapped on every access: 2.6 ms per parse of a small map, 0.17 ms shared);
  layout/construct.rs: an `<svg>` parsed by box construction leaves `dirty_svgs`, so a change parses it once, not
  twice.
- A/B switches (off by default, read once): BLITZ_LEGACY_RESOLVE=1 (the whole resolve every time, animations ticked
  at every resolve, paint damage measured per resolve and a filtered element's damage the whole window, as before),
  BLITZ_LEGACY_SVG=1 (unshared font faces, the double SVG parse).
- blitz-paint render.rs `create_css_rect`: border widths from Stylo's computed style, not Taffy's per-edge rounding (a
  1px border at a fractional scale came out 1 on one side and 0 on the other), with a none or hidden side zero: its
  computed width stays `medium` (3px; only the resolved value is zeroed), which inset every border-less box's padding
  box by 3px (overflow clips cut a line's first letter, 11-23 to 11-24).
- blitz-dom: a style set through the style object marks its `style` attribute stale (`style_text_stale`); `sync_style_text`
  writes it before the attribute, the markup or a clone is read. Stylo's block was the only place that had it.
- blitz-dom caret.rs `text_client_rects`: a text range's rectangle on each line it crosses (Range.getClientRects).
- blitz-dom node/serialize.rs: HTML end tags and void elements (an empty div was `<div />`), and comments.
- blitz-dom document.rs `deep_clone_node`: a template's copy gets contents of its own; both held the same id.
- blitz-dom measure.rs `measure_text`: text sized by a CSS `font` value, with no element (a canvas's measureText).
- blitz-dom stylo_to_parley.rs `font_variations`: the `opsz` axis follows the font size (font-optical-sizing: auto), as
  browsers set it. macOS's system font stayed at its 28 px cut, so 12 px text came out narrower than in a browser.
- blitz-dom assets/default.css: `::placeholder` has Chrome's grey.
- blitz-dom layout/inline.rs: a box fitted to a definite width counts its floats (upstream: none, so a positioned box of
  floats was as wide as its widest one).
- blitz-dom layout/mod.rs: a `textarea` without `cols` is 20 columns wide (upstream: 300 px), and one whose width is in
  percent does not hold its container open.
- blitz-dom layout/mod.rs: a flex row fitted to a definite width (absolute, floated, inline-block or inside one) shrinks
  to its narrowest content. Taffy gives it its widest.
- blitz-paint render.rs, render/border.rs: an outline paints after the element's content (upstream: before its
  background), inside its opacity group, and follows `outline-offset` (upstream ignores it).
- blitz-paint render.rs `paint_scene`: the root background fills the union of its rect and the painted area itself.
  - A region's paint (`paint_scene_region`) is as large as the region and offset to it. A root shorter or narrower than the region (html and body of no height, every element positioned) left part of the region unpainted: transparent over the window's clear colour.
  - A full paint's area is the viewport, which the rect already covered, so it is unchanged.
- Compositor layers: elements an embedder draws from textures of its own and composites over the document with the
  element's transform and opacity, so a change of those alone repaints nothing (scriptc-host-core
  `compositor_layers.rs`).
  - blitz-dom layout/paint_damage.rs `set_compositor_layers`, `take_layer_damage` (`LayerDamage`),
    `compositor_layer_candidates`, `composite_animated_elements`, `pending_paint_damage`, `damage_region`: the damage
    pass measures a layer's elements (those whose containing-block chain reaches its root) in the root's border-box
    space and damages the layer, not the document; a root restyled in transform or opacity alone
    (`composite_only_change`) damages neither. Each element's record carries the layer it was measured in, so an element
    moving between the window and a layer damages both.
    The candidate walk goes through `display: contents` (no box of its own, its children have theirs) and stops at
    `display: none`. `glyph_run_ink`: a glyph run's outline bounds, for the probe's overlap check.
  - blitz-dom layout/damage.rs `CONTENT_DAMAGE`, node.rs `insert_damage`, `note_own` with the damage: damage that is not
    a restyle's (a mutation, text, a caret, an embedder's repaint) is told apart, so a root restyled in transform the
    frame its text changed still repaints its texture.
  - blitz-paint render.rs and lib.rs `set_layer_paint` (`LayerPaint`), `paint_layer`: a document paint leaves out the
    layers an embedder composites, or marks where each would paint (a sentinel image fill carrying its parent transform,
    for the embedder's check that compositing it changes no pixel); a layer's own paint draws its root under the
    layer's transform at opacity 1.
- blitz-dom node.rs `is_stacking_context_root`: `will-change` naming transform, opacity, or a property that creates a
  stacking context on any box makes one, as browsers do (CSS Will Change 1 §2). Was: none, so a z-indexed child of a
  `will-change: transform` element was lifted past it into an ancestor's context, painted and hit-tested over later
  siblings (the fixture `will-change-stacking`). The element is not made a containing block for absolute and fixed
  descendants, which the specification also asks of `will-change: transform`.
- blitz-dom layout/paint_damage.rs (compositor layers): a layer's elements are those whose paint-parent chain reaches its
  root: the stacking context a z-indexed box is lifted to (`hoisted_boxes`), else the containing block. Each is measured
  from there as blitz-paint paints it (the context's scroll and the box's offset from it). Was: the containing-block
  chain alone, which put a z-indexed box lifted to the root, but placed from a box outside it, in the document
  (the validator's guard layers-positioned-descendants).
- blitz-paint render.rs `render_element` (`subtree_ink`): an opacity group (an opacity under 1, no filter, no blend, no
  backdrop filter) holds the element's whole rendering, its outer box shadow and outline included, clipped to the
  subtree's extent (the border box and the scrollable overflow, grown by the largest ink in the subtree), as browsers
  paint it. Was: the shadow and the outline drawn before the group at full strength, and the group clipped to the border
  box, cutting off overflowing children (the pins opacity-box-shadow and opacity-overflow). A filtered or blended
  element keeps its effect layer as before.
- blitz-dom layout/paint_damage.rs `painted_box`, the damage pass: an element's rect takes in its inline content's line
  boxes where they reach past its box (unless it clips its overflow), grown by half the font size for overhanging
  glyphs, and anonymous boxes (`::before`, `::after`, wrappers) are measured on their own. Was: element border boxes
  alone, so text past its block left its old image when it shrank, a pseudo-element moved with its element kept its old
  image, and a compositor layer's texture left both out (the pins damage-inline-overflow and damage-pseudo-moved, the
  guards layers-inline-overflow and layers-pseudo-overflow). blitz-paint's opacity group takes the element's own
  `painted_box` into its extent.
- blitz-dom node.rs `is_root_element`, `hit_inner`, layout/paint_tree.rs `hoisted_child_position`: the root
  element's fixed-position boxes, which stand against the viewport, are told by `is_root_element` (the document node's
  element child). Was: a box with no containing block of its own, which the root element never is (its layout parent
  is the document node), so a z-indexed fixed box was placed as though it scrolled with the page, painted and hit there
  (the pin fixed-scrolled), and the hit test never took the window's scroll off a fixed box. The host's hit test now
  gives Blitz page coordinates (scriptc-host-core dom.rs; the pin hit-scrolled-viewport), which made the second show.
- blitz-dom node.rs `hit_inner`: the point is taken into the box's border-box space (its transform undone) before its
  scroll is added for its content, and the box's own bounds are tested there. Was: the scroll added first and the
  bounds tested in the scrolled space from 0, so a point above or left of a scrolled box, over content scrolled out
  past its top, counted as inside it, and its overflow clip let that content take the hit (the pin hit-scroll-clip).
- blitz-dom node.rs `hit_inner`, `inside_rounded_corners`: a box's rounded corners bound its hits, for the box and
  for the content it clips (radii that overlap scaled down together, as CSS has it). Was: its rectangle, so a point in
  a rounded overflow clip's cut-away corner found the clipped child (the pin hit-rounded-clip).
- blitz-dom layout/paint_damage.rs `screen_affine`: a fixed box of the root element is measured against the
  viewport, the window's scroll taken back off, as blitz-paint draws it. Was: measured as though it scrolled, so once
  the window scrolled a moved fixed box left its old image and missed its new place (the pin damage-fixed-scrolled).
- blitz-dom stylo.rs `resolve_stylist`, document.rs `suspended_animations`: the CSS animations and transitions of
  an element inside a `display: none` element end (CSS Animations 1: `display: none` ends those of the element and its
  descendants) and start afresh when it shows again (restyled, the pass given the rule-change flag that Stylo's
  `needs_animations_update` reads). Was: they ran on, ticked and restyled every frame for boxes nobody sees (the pin
  animation-display-none-descendant). An element's own `display: none` is Stylo's (servo/animation.rs).
- blitz-dom layout/paint_tree.rs `attach_hoisted_past_parent`, `hoisted_child_position`, node.rs `paints_lifted`,
  `clips_overflow`, `hit_inner`, blitz-paint render.rs `render_element`: an absolute or fixed box whose nearest
  stacking-context ancestor lies between it and its containing block paints in that context (CSS 2.1 Appendix E),
  placed from its containing block all the same. An opacity group fades such descendants wherever they are placed,
  its extent taking them in; the boxes between are not culled by their own extent, nor refused by the hit test at a
  point outside them. Not when the context or a box between clips its overflow (the box would be clipped there, which
  it is not): it stays with its containing block as before. Was: painted from its containing block, outside the
  group, unfaded (the pin opacity-positioned-descendants). A fixed box inside a z-indexed positioned element, which
  took that element's z-index in its containing block's list, now stacks inside the element's context by its own. A
  lifted box in an inline root is hit from the root's border box, as it is painted (was: from its content box).
- blitz-dom layout/paint_damage.rs, the damage pass: inline content damaged by its own change (a span, its text, an
  inline-block, up through inline-level boxes) damages the inline root that lays it out, whose rect holds its line
  boxes' ink. Was: only the span's own rect, which is empty (an inline span has no layout box), so a span's text change
  was not repainted, nor text after it that moved inside the root's unchanged box (the pin damage-span-text).
- blitz-dom layout/paint_damage.rs `text_ink`, `painted_box`, node/text.rs `TextLayout::ink`, layout/inline.rs: an
  inline root's rect takes in its glyphs' own ink, measured once per layout: each glyph's outline bounds from the font
  (skrifa, at the run's size and variation; a synthetic italic's slant and bold added, and a pixel), each run's em box
  (its inline background), and, around decorated runs and a span's text shadow, as far as those reach. Was: the line
  boxes grown by half the root's own font size on every side, which cut the overhang of a larger font inside it in a
  compositor layer's texture and left stale pixels in place (the guard layers-glyph-overhang), and damaged half an em
  around every text change (twice the area of a small cell; promoted boxes of large text fell back for overlap).
- blitz-dom node.rs `set_stacking_custom_properties`, `is_stacking_context_root`: custom properties an embedder names
  make an element that sets one itself (not inheriting it unchanged, and not `none`) a stacking context, as
  `will-change` does. The host names its `--layer-effect`, an effect it draws on the element's compositor layer,
  which must be a stacking context. Was: none, so an effect needed `isolation: isolate` to be drawn at all.
- blitz-paint lib.rs and render.rs `paint_layer_at`: `paint_layer` into a slot of a shared scene, the root placed by
  the caller's transform and what it paints clipped to the slot, so an embedder paints several layers' textures as one
  scene (an atlas) and copies each out.
- blitz-dom document.rs `DrawableHit`, `set_drawable_hit`, `through_drawables` (and the `DrawableHit` re-export in
  lib.rs): an embedder's hit through a drawable canvas, which `set_hover_to` (and so `refresh_hover`) takes a hit on a
  drawable canvas on through. `:hover` then lands where the page drew an element by its geometry, as the embedder's
  clicks and `elementFromPoint` do. Was: hover stopped at the canvas, so a drawable element's `:hover` never applied
  (the generic-host pin `drawable-hover-nested`). Without a hook set, nothing changes.
- blitz-dom node/element.rs `script_animation_style`, `set_script_animation_style`, document.rs
  `set_script_animation_style`, `script_animating`, stylo.rs `animation_rule` and `has_animations`: an embedder's script
  animations (Web Animations' `element.animate`) give an element declarations that Stylo's animation rule takes after
  its CSS animations, so they are computed style at the animation origin, and the document renders every frame while
  they run. An element with them shares no style.
- blitz-dom document.rs `css_animations`, `cancel_css_animation`, `serialize_declaration` (and the `CssAnimationInfo`,
  `CssAnimationState` re-exports in lib.rs): the CSS transitions and animations Stylo runs on an element (or a subtree),
  with their timing, state and keyframes, canceling one, and a declaration's specified value serialized: an embedder's
  `getAnimations()`, CSSTransition and CSSAnimation objects, and `getKeyframes()`.
