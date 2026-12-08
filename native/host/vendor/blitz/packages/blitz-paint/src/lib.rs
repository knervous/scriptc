//! Paint a [`blitz_dom::BaseDocument`] by pushing [`anyrender`] drawing commands into
//! an impl [`anyrender::PaintScene`].

#![allow(clippy::collapsible_if)]

mod color;
mod debug_overlay;
mod filters;
mod gradient;
mod kurbo_css;
mod layers;
mod render;
mod sizing;
mod text;

use std::collections::HashMap;

use anyrender::{PaintScene, Scene};
use blitz_dom::{BaseDocument, NodeId, util::Color};
use render::BlitzDomPainter;

const FONT_EMBOLDEN_ENABLED: bool = cfg!(any(
    feature = "font-embolden",
    all(feature = "apple-font-embolden", target_os = "macos"),
    all(feature = "apple-font-embolden", target_os = "ios"),
));

/// The default color for text selection highlights
const SELECTION_COLOR: Color = Color::from_rgb8(180, 213, 255);

/// Pre-computed `Scene`s for each CustomWidget, keyed by `(document id, node id)`
type CustomWidgetSceneMap = HashMap<(usize, NodeId), Scene>;

/// Paint a [`blitz_dom::BaseDocument`] by pushing drawing commands into
/// an impl [`anyrender::PaintScene`].
///
/// This function assumes that the styles and layout in the [`BaseDocument`] are already
/// resolved. Please ensure that this is the case before trying to paint.
///
/// The implementation of [`PaintScene`] is responsible for handling the commands that are pushed into it.
/// Generally this will involve executing them to draw a rasterized image/texture. But in some cases it may choose to
/// transform them to a vector format (e.g. SVG/PDF) or serialize them in raw form for later use.
pub fn paint_scene(
    scene: &mut impl PaintScene,
    doc: &mut BaseDocument,
    scale: f64,
    width: u32,
    height: u32,
    x_offset: u32,
    y_offset: u32,
) {
    // Run `.paint()` on every custom widget in the document (and all subdocuments) ahead of time.
    // This helps us avoid borrow-checker issues as we recurse down the tree (`.paint()` require `&mut self`).
    //
    // TODO: Take widget and sub-document visibility into account
    #[allow(unused_mut)]
    let mut custom_widget_scenes: CustomWidgetSceneMap = HashMap::new();
    #[cfg(feature = "custom-widget")]
    build_custom_widget_scenes(&mut custom_widget_scenes, doc, scene, scale);

    let generator = BlitzDomPainter::new(
        doc,
        scale,
        width,
        height,
        x_offset as f64,
        y_offset as f64,
        &custom_widget_scenes,
    )
    // [fork] The embedder's compositor layers (`set_layer_paint`).
    .with_layer_marks();
    generator.paint_scene(scene);

    // println!(
    //     "Rendered using {} clips (depth: {}) (wanted: {})",
    //     CLIPS_USED.load(atomic::Ordering::SeqCst),
    //     CLIP_DEPTH_USED.load(atomic::Ordering::SeqCst),
    //     CLIPS_WANTED.load(atomic::Ordering::SeqCst)
    // );
}

/// [fork] Paint only `region` of the document (device pixels, whole numbers) into a
/// target of the region's size whose top-left shows the region's: what a host repaints for
/// a frame's paint damage (blitz-dom `take_paint_damage`). Elements outside it are culled.
/// [fork] An embedder's image for a canvas (render.rs).
pub use render::set_canvas_image;
/// [fork] Compositor layers: elements an embedder composites from textures of their own (render.rs).
pub use render::{LayerPaint, set_layer_paint};

/// [fork] A compositor layer's texture: the element `node`'s subtree as the document paints it (its descendants,
/// effects, clips and the layers marked inside it, [`set_layer_paint`]), the element itself under `transform` (from its
/// border-box space, device px at `scale`, to the target's pixels) in place of its offset and own transform, and at
/// opacity 1 (the embedder composites the texture with the element's opacity and transform), into a `width` x `height`
/// target. Styles and layout must be resolved.
pub fn paint_layer(scene: &mut impl PaintScene, doc: &BaseDocument, node: NodeId, scale: f64, transform: kurbo::Affine, width: u32, height: u32) {
    let custom_widget_scenes: CustomWidgetSceneMap = HashMap::new();
    let generator = BlitzDomPainter::new(doc, scale, width, height, 0.0, 0.0, &custom_widget_scenes);
    generator.paint_layer(scene, node, transform);
}

/// [fork] [`paint_layer`] into a `width` x `height` slot at (`x`, `y`) (device pixels) of a shared scene: `transform`
/// takes the root's border-box space to the scene (the slot's origin included), and what it paints is clipped to the
/// slot. Several layers' textures are painted as one scene this way (an atlas), then copied out to their own targets.
#[allow(clippy::too_many_arguments)]
pub fn paint_layer_at(scene: &mut impl PaintScene, doc: &BaseDocument, node: NodeId, scale: f64, transform: kurbo::Affine, width: u32, height: u32, x: f64, y: f64) {
    let custom_widget_scenes: CustomWidgetSceneMap = HashMap::new();
    let generator = BlitzDomPainter::new(doc, scale, width, height, 0.0, 0.0, &custom_widget_scenes);
    generator.paint_layer_at(scene, node, transform, kurbo::Vec2::new(x, y));
}

/// [fork] Paints the element `node`'s subtree alone into a `width` x `height` target (device pixels at `scale`), its
/// border box at the target's origin: no ancestor's transform, clip, opacity or neighbour and no document background.
/// HTML-in-Canvas's element image (`drawElementImageToTexture`): a drawable canvas's child, which the document does
/// not paint, painted where the page asks for it. Styles and layout must be resolved.
pub fn paint_element(scene: &mut impl PaintScene, doc: &BaseDocument, node: NodeId, scale: f64, width: u32, height: u32) {
    let custom_widget_scenes: CustomWidgetSceneMap = HashMap::new();
    let generator = BlitzDomPainter::new(doc, scale, width, height, 0.0, 0.0, &custom_widget_scenes);
    generator.paint_element(scene, node);
}

/// [fork] [`paint_element`] into a slot of a shared scene: the element's border box at (`x`, `y`) (device pixels), and
/// what it paints clipped to the `width` x `height` box there. Several element images are painted as one scene this way
/// (an atlas), then copied out to their own targets.
pub fn paint_element_at(scene: &mut impl PaintScene, doc: &BaseDocument, node: NodeId, scale: f64, width: u32, height: u32, x: f64, y: f64) {
    let custom_widget_scenes: CustomWidgetSceneMap = HashMap::new();
    let generator = BlitzDomPainter::new(doc, scale, width, height, 0.0, 0.0, &custom_widget_scenes);
    generator.paint_element_at(scene, node, kurbo::Vec2::new(x, y));
}

pub fn paint_scene_region(scene: &mut impl PaintScene, doc: &mut BaseDocument, scale: f64, region: kurbo::Rect) {
    #[allow(unused_mut)]
    let mut custom_widget_scenes: CustomWidgetSceneMap = HashMap::new();
    #[cfg(feature = "custom-widget")]
    build_custom_widget_scenes(&mut custom_widget_scenes, doc, scene, scale);
    let mut generator = BlitzDomPainter::new(
        doc,
        scale,
        region.width() as u32,
        region.height() as u32,
        -region.x0,
        -region.y0,
        &custom_widget_scenes,
    )
    // [fork] The embedder's compositor layers (`set_layer_paint`).
    .with_layer_marks();
    generator.clip_origin = (region.x0, region.y0);
    generator.paint_scene(scene);
}

#[cfg(feature = "custom-widget")]
fn build_custom_widget_scenes(
    custom_widget_scenes: &mut CustomWidgetSceneMap,
    doc: &mut BaseDocument,
    render_ctx: &mut impl anyrender::RenderContext,
    scale: f64,
) {
    let doc_id = doc.id();

    // Process scenes for every custom widget in the document
    let custom_widget_node_ids = doc.custom_widget_node_ids();
    for node_id in custom_widget_node_ids.into_iter() {
        if let Some(scene) = process_custom_widget_node(doc, render_ctx, node_id, scale) {
            custom_widget_scenes.insert((doc_id, node_id), scene);
        }
    }

    // Recurse into sub documents
    let sub_document_node_ids = doc.sub_document_node_ids();
    for node_id in sub_document_node_ids.into_iter() {
        if let Some(sub_doc) = doc.get_node_mut(node_id).and_then(|node| node.subdoc_mut()) {
            let mut inner = sub_doc.inner_mut();
            build_custom_widget_scenes(custom_widget_scenes, &mut inner, render_ctx, scale);
        }
    }
}

#[cfg(feature = "custom-widget")]
fn process_custom_widget_node(
    doc: &mut BaseDocument,
    render_ctx: &mut impl anyrender::RenderContext,
    node_id: NodeId,
    scale: f64,
) -> Option<Scene> {
    use blitz_dom::node::{CustomWidgetStatus, ProxyRenderContext};

    let node = doc.get_node_mut(node_id)?;
    let width = (node.final_layout().size.width as f64 * scale) as u32;
    let height = (node.final_layout().size.height as f64 * scale) as u32;

    if width == 0 || height == 0 {
        return None;
    }

    let style = (*node.stylo_element_data().primary_styles()?).clone();
    let element = node.data.downcast_element_mut()?;
    let widget_data = element.custom_widget_data_mut()?;

    let mut render_ctx = ProxyRenderContext {
        inner: render_ctx,
        resource_ids: &mut widget_data.active_resource_ids,
    };

    if widget_data.status == CustomWidgetStatus::Suspended {
        widget_data.widget.can_create_surfaces(&mut render_ctx);
        widget_data.status = CustomWidgetStatus::Active;
    }

    let widget_scene = widget_data
        .widget
        .paint(&mut render_ctx, &style, width, height, scale);

    Some(widget_scene)
}
