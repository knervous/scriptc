//! [fork] The `<select>` element: which of its options are selected (HTML's selectedness), and the drop-down control's
//! own line, the selected option's label beside an arrow. Upstream hides every `<option>`, so a select was an empty box.
//!
//! A drop-down (no `multiple`, `size` up to 1) is a leaf as wide as its widest label, laid out here and painted by
//! blitz-paint (`draw_select`). A list box lays its options out as blocks (default.css).

use crate::layout::damage::ALL_DAMAGE;
use crate::node::{SpecialElementData, TextBrush};
use crate::{BaseDocument, Node};
use blitz_traits::node_id::NodeId;
use markup5ever::local_name;
use style::properties::ComputedValues;
use style::servo_arc::Arc as ServoArc;
use style_dom::ElementState;

/// The space Chromium keeps beside a drop-down's label (CSS px), the arrow in the second.
pub const LABEL_START: f32 = 4.0;
pub const LABEL_END: f32 = 16.0;

#[derive(Clone, Default)]
pub struct SelectData {
    /// Script selected nothing (`value` set to no option's, `selectedIndex = -1`): no option stands in.
    pub none: bool,
    /// The options changed since the label was laid out.
    stale: bool,
    /// The style and scale it was laid out in.
    laid_out_in: Option<(ServoArc<ComputedValues>, f32)>,
    /// The widest option's label and the line's height, in CSS px.
    pub widest: f32,
    pub line: f32,
    /// The selected option's label.
    pub label: Option<Box<parley::Layout<TextBrush>>>,
}

fn is(node: &Node, tag: &str) -> bool {
    node.data.downcast_element().is_some_and(|e| &*e.name.local == tag)
}

impl BaseDocument {
    /// A select that shows one line and opens a menu.
    pub fn is_drop_down(&self, id: NodeId) -> bool {
        self.nodes.get(id).is_some_and(|n| {
            is(n, "select") && n.attr(local_name!("multiple")).is_none() && n.attr(local_name!("size")).and_then(|s| s.trim().parse::<u32>().ok()).unwrap_or(0) <= 1
        })
    }

    /// The select's options in order: its children and its optgroups' children.
    pub fn select_options(&self, select: NodeId) -> Vec<NodeId> {
        let mut options = Vec::new();
        for &child in self.nodes[select].children.iter() {
            if is(&self.nodes[child], "option") {
                options.push(child);
            } else if is(&self.nodes[child], "optgroup") {
                options.extend(self.nodes[child].children.iter().copied().filter(|c| is(&self.nodes[*c], "option")));
            }
        }
        options
    }

    /// The select an option belongs to.
    pub fn select_of(&self, option: NodeId) -> Option<NodeId> {
        let parent = self.nodes.get(option)?.parent?;
        let at = if is(&self.nodes[parent], "optgroup") { self.nodes[parent].parent? } else { parent };
        is(&self.nodes[at], "select").then_some(at)
    }

    fn flagged(&self, option: NodeId) -> bool {
        match self.nodes[option].data.downcast_element().map(|e| &e.special_data) {
            Some(SpecialElementData::OptionSelected(on)) => *on,
            _ => self.nodes[option].attr(local_name!("selected")).is_some(),
        }
    }

    pub fn option_disabled(&self, option: NodeId) -> bool {
        let node = &self.nodes[option];
        node.attr(local_name!("disabled")).is_some()
            || node.parent.is_some_and(|p| is(&self.nodes[p], "optgroup") && self.nodes[p].attr(local_name!("disabled")).is_some())
    }

    /// The selected options. A drop-down has one unless it has no option to select or script selected none: the last one
    /// marked, else the first that is not disabled.
    pub fn selected_options(&self, select: NodeId) -> Vec<NodeId> {
        let options = self.select_options(select);
        let marked: Vec<NodeId> = options.iter().copied().filter(|o| self.flagged(*o)).collect();
        if self.nodes[select].attr(local_name!("multiple")).is_some() {
            return marked;
        }
        let none = matches!(self.nodes[select].data.downcast_element().map(|e| &e.special_data), Some(SpecialElementData::Select(s)) if s.none);
        let stand_in = || options.iter().copied().find(|o| !self.option_disabled(*o)).filter(|_| !none && self.is_drop_down(select));
        marked.last().copied().or_else(stand_in).into_iter().collect()
    }

    pub fn option_selected(&self, option: NodeId) -> bool {
        match self.select_of(option) {
            Some(select) => self.selected_options(select).contains(&option),
            None => self.flagged(option),
        }
    }

    fn mark_option(&mut self, option: NodeId, on: bool) {
        let node = &mut self.nodes[option];
        if let Some(element) = node.data.downcast_element_mut() {
            element.special_data = SpecialElementData::OptionSelected(on);
            if element.element_state.contains(ElementState::CHECKED) != on {
                element.element_state.set(ElementState::CHECKED, on);
                node.set_restyle_hint(style::invalidation::element::restyle_hints::RestyleHint::restyle_subtree());
                node.mark_ancestors_dirty();
            }
        }
    }

    /// `option.selected = on`. In a select of one, selecting an option unselects the others.
    pub fn set_option_selected(&mut self, option: NodeId, on: bool) {
        match self.select_of(option) {
            Some(select) if on && self.nodes[select].attr(local_name!("multiple")).is_none() => self.pick_option(select, Some(option)),
            select => {
                self.mark_option(option, on);
                if let Some(select) = select {
                    option_changed(self, select);
                }
            }
        }
    }

    /// Selects `option` alone, or none.
    pub fn pick_option(&mut self, select: NodeId, option: Option<NodeId>) {
        for o in self.select_options(select) {
            self.mark_option(o, Some(o) == option);
        }
        option_changed(self, select);
        if option.is_none()
            && let Some(data) = self.select_data(select)
        {
            data.none = true;
        }
    }

    fn select_data(&mut self, select: NodeId) -> Option<&mut SelectData> {
        let element = self.nodes[select].data.downcast_element_mut()?;
        if !matches!(element.special_data, SpecialElementData::Select(_)) {
            element.special_data = SpecialElementData::Select(Box::new(SelectData { stale: true, ..Default::default() }));
        }
        match &mut element.special_data {
            SpecialElementData::Select(data) => Some(data),
            _ => None,
        }
    }

    /// An option's text, with white space stripped and collapsed.
    pub fn option_text(&self, option: NodeId) -> String {
        self.nodes[option].text_content().split_ascii_whitespace().collect::<Vec<_>>().join(" ")
    }

    /// What a drop-down shows for an option.
    pub fn option_label(&self, option: NodeId) -> String {
        match self.nodes[option].attr(local_name!("label")) {
            Some(label) if !label.is_empty() => label.to_string(),
            _ => self.option_text(option),
        }
    }

    /// Lays a drop-down's label out when its options, its style or the scale changed.
    pub(crate) fn layout_select(&mut self, select: NodeId, scale: f32) {
        let Some(style) = self.nodes[select].primary_styles().map(|s| s.clone()) else { return };
        let Some(data) = self.select_data(select) else { return };
        if !data.stale && data.laid_out_in.as_ref().is_some_and(|(s, at)| ServoArc::ptr_eq(s, &style) && *at == scale) {
            return;
        }
        let options = self.select_options(select);
        // Chromium measures an optgroup's options behind four spaces, as its menu shows them.
        let measured = |o: &NodeId| format!("{}{}", if self.nodes[*o].parent == Some(select) { "" } else { "    " }, self.option_label(*o));
        let all = options.iter().map(measured).collect::<Vec<_>>().join("\n");
        let chosen = self.selected_options(select).first().map(|o| self.option_label(*o)).unwrap_or_default();
        let mut parley_style = crate::stylo_to_parley::style(select, &style);
        parley_style.white_space_collapse = parley::WhiteSpaceCollapse::Preserve;
        let mut lay_out = |text: &str| {
            let mut font_ctx = self.font_ctx.lock().unwrap();
            let mut builder = self.layout_ctx.tree_builder(&mut font_ctx, scale, true, &parley_style);
            builder.push_text(text);
            let mut layout = builder.build().0;
            layout.break_all_lines(None);
            layout
        };
        let widest = if all.is_empty() { 0.0 } else { lay_out(&all).full_width() / scale };
        // A line's height, whatever is selected.
        let line = lay_out("x").height() / scale;
        let label = lay_out(&chosen);
        if let Some(data) = self.select_data(select) {
            *data = SelectData { none: data.none, stale: false, laid_out_in: Some((style, scale)), widest: widest.ceil(), line, label: Some(Box::new(label)) };
        }
    }
}

/// A change at `id`, in or under a select: the options are read again, and one may stand in again.
pub(crate) fn option_changed(doc: &mut BaseDocument, id: NodeId) {
    let mut at = Some(id);
    // A select's options are at most three levels up from their text.
    for _ in 0..4 {
        let Some(node) = at.and_then(|id| doc.nodes.get(id)) else { return };
        let up = node.parent;
        match node.data.downcast_element().map(|e| &*e.name.local) {
            Some("select") => {
                let select = node.id;
                if let Some(data) = doc.select_data(select) {
                    data.stale = true;
                    data.none = false;
                }
                let node = &mut doc.nodes[select];
                node.insert_damage(ALL_DAMAGE);
                node.mark_ancestors_dirty();
                return;
            }
            Some("option" | "optgroup") | None => at = up,
            Some(_) => return,
        }
    }
}
