//! Serialization of nodes to HTML, and of inline `<svg>` subtrees to SVG source for usvg.

use markup5ever::{QualName, ns};
use style_traits::values::ToCss;

use super::{Node, NodeData};

#[derive(Clone, Copy)]
enum OutputStyle {
    Normal,
    Pretty,
}

#[derive(Clone, Copy)]
struct SerializeOpts {
    style: OutputStyle,
    /// Replace `currentColor` in attribute values with the element's computed `color`
    resolve_current_color: bool,
    /// Declare the `xlink` prefix on the root element so that the output is well-formed XML
    declare_xlink_ns: bool,
}

impl SerializeOpts {
    const fn html(style: OutputStyle) -> Self {
        Self {
            style,
            resolve_current_color: false,
            declare_xlink_ns: false,
        }
    }
}

const XLINK_NS: &str = "http://www.w3.org/1999/xlink";

/// Writes an attribute's serialized name, per the HTML fragment serialization algorithm
fn write_attr_name(name: &QualName, writer: &mut String) {
    match name.ns {
        ns!() | ns!(html) => {}
        ns!(xml) => writer.push_str("xml:"),
        ns!(xmlns) if name.local.as_str() == "xmlns" => {}
        ns!(xmlns) => writer.push_str("xmlns:"),
        ns!(xlink) => writer.push_str("xlink:"),
        _ => {
            if let Some(prefix) = &name.prefix {
                writer.push_str(prefix);
                writer.push(':');
            }
        }
    }
    writer.push_str(&name.local);
}

/// Text and attribute values escaped as HTML's fragment serialization escapes them: a no-break space is written out (as
/// XML's `&#160;` for usvg), a quote only in an attribute.
fn escape(text: &str, attribute: bool, xml: bool, writer: &mut String) {
    for c in text.chars() {
        match c {
            '&' => writer.push_str("&amp;"),
            '\u{a0}' => writer.push_str(if xml { "&#160;" } else { "&nbsp;" }),
            '<' => writer.push_str("&lt;"),
            '>' => writer.push_str("&gt;"),
            '"' if attribute => writer.push_str("&quot;"),
            c => writer.push(c),
        }
    }
}

/// HTML's void elements (no content, no end tag).
fn is_void(tag: &str) -> bool {
    matches!(tag, "area" | "base" | "br" | "col" | "embed" | "hr" | "img" | "input" | "link" | "meta" | "source" | "track" | "wbr")
}

fn is_xlink_ns_decl(name: &QualName) -> bool {
    (name.ns == ns!(xmlns) && name.local.as_str() == "xlink")
        || name.local.as_str() == "xmlns:xlink"
}

impl Node {
    /// Renders the HTML of this node and all its children as a `String` without extra whitespace.
    ///
    /// Example output:
    ///
    /// ```text
    /// <html><head></head><body><main id="main"><div class="arbitrary-class"></div></main></body></html>
    /// ```
    pub fn outer_html(&self) -> String {
        let mut output = String::new();
        self.write_outer_html(&mut output);
        output
    }

    /// Renders the HTML of this node and all its children as a `String` with whitespace for human
    /// readability.
    ///
    /// Example output:
    ///
    /// ```text
    /// <html>
    ///   <head />
    ///   <body>
    ///     <main id="main">
    ///       <div class="arbitrary-class" />
    ///     </main>
    ///   </body>
    /// </html>
    /// ```
    pub fn outer_html_pretty(&self) -> String {
        let mut output = String::new();
        self.write_outer_html_pretty(&mut output);
        output
    }

    pub fn write_outer_html(&self, writer: &mut String) {
        self.write_outer_html_in_style(writer, SerializeOpts::html(OutputStyle::Normal), 0);
    }

    pub fn write_outer_html_pretty(&self, writer: &mut String) {
        self.write_outer_html_in_style(writer, SerializeOpts::html(OutputStyle::Pretty), 0);
    }

    /// Serializes this `<svg>` subtree as a standalone SVG document for usvg, with
    /// `currentColor` resolved against each element's computed `color`.
    #[cfg(feature = "svg")]
    pub(crate) fn svg_source(&self) -> String {
        let mut output = String::new();
        let opts = SerializeOpts {
            style: OutputStyle::Normal,
            resolve_current_color: true,
            declare_xlink_ns: true,
        };
        self.write_outer_html_in_style(&mut output, opts, 0);
        output
    }

    fn write_outer_html_in_style(&self, writer: &mut String, opts: SerializeOpts, nesting: usize) {
        const INDENT: &str = "  ";
        let style = opts.style;
        // [fork] A template's markup is its contents'.
        let contents = self.element_data().and_then(|el| el.template_contents);
        let children = contents.map_or_else(|| self.dom_child_ids(), |id| &self.tree()[id].children);
        let has_children = !children.is_empty();
        let current_color = opts
            .resolve_current_color
            .then(|| self.primary_styles())
            .flatten()
            .map(|style| style.clone_color())
            .map(|color| color.to_css_string());

        match &self.data {
            NodeData::Document(_) => {}
            // [fork] HTML keeps its comments; usvg's source needs none.
            NodeData::Comment { contents } if !opts.declare_xlink_ns && matches!(style, OutputStyle::Normal) => {
                writer.push_str("<!--");
                writer.push_str(contents);
                writer.push_str("-->");
            }
            NodeData::Comment { .. } => {}
            NodeData::AnonymousBlock(_) => {}
            // NodeData::Doctype { name, .. } => write!(s, "DOCTYPE {name}"),
            NodeData::Text(data) => {
                if matches!(style, OutputStyle::Pretty) {
                    for _ in 0..nesting {
                        writer.push_str(INDENT);
                    }
                }
                let in_raw_text_element = self
                    .parent
                    .and_then(|id| self.tree()[id].data.downcast_element())
                    .is_some_and(|el| {
                        // Documents are parsed with scripting disabled, so `<noscript>` is not raw text
                        el.name.ns == ns!(html)
                            && matches!(
                                el.name.local.as_ref(),
                                "style"
                                    | "script"
                                    | "xmp"
                                    | "iframe"
                                    | "noembed"
                                    | "noframes"
                                    | "plaintext"
                            )
                    });
                if in_raw_text_element {
                    writer.push_str(data.content.as_str());
                } else {
                    escape(data.content.as_str(), false, opts.declare_xlink_ns, writer);
                }
                if matches!(style, OutputStyle::Pretty) {
                    writer.push('\n');
                }
            }
            NodeData::Element(data) => {
                if matches!(style, OutputStyle::Pretty) {
                    for _ in 0..nesting {
                        writer.push_str(INDENT);
                    }
                }
                writer.push('<');
                writer.push_str(&data.name.local);

                if opts.declare_xlink_ns
                    && nesting == 0
                    && !data.attrs().iter().any(|attr| is_xlink_ns_decl(&attr.name))
                {
                    writer.push_str(" xmlns:xlink=\"");
                    writer.push_str(XLINK_NS);
                    writer.push('"');
                }

                // [fork] For usvg, an SVG element's paint comes from its computed style (presentation attributes
                // and the page's CSS together, the cascade's answer) written as its style attribute.
                let presentation = (opts.resolve_current_color && data.name.ns == ns!(svg))
                    .then(|| self.primary_styles())
                    .flatten()
                    .map(|style| svg_presentation_css(&style, current_color.as_deref()));
                for attr in data.attrs() {
                    if presentation.is_some() && attr.name.ns == ns!() && &*attr.name.local == "style" {
                        continue;
                    }
                    writer.push(' ');
                    write_attr_name(&attr.name, writer);
                    writer.push_str("=\"");
                    #[allow(clippy::unnecessary_unwrap)] // Convert to if-let chain once stabilised
                    if current_color.is_some() && attr.value.contains("currentColor") {
                        let value = attr
                            .value
                            .replace("currentColor", current_color.as_ref().unwrap());
                        escape(&value, true, opts.declare_xlink_ns, writer);
                    } else {
                        escape(&attr.value, true, opts.declare_xlink_ns, writer);
                    }
                    writer.push('"');
                }
                if let Some(css) = presentation {
                    writer.push_str(" style=\"");
                    escape(&css, true, opts.declare_xlink_ns, writer);
                    writer.push('"');
                }
                // [fork] XML (usvg's source) closes an empty element in its tag. In HTML that reads as an open tag: a void
                // element has no end tag, any other its own.
                let xml = opts.declare_xlink_ns;
                if !has_children && xml {
                    writer.push_str(" /");
                }
                writer.push('>');
                if !has_children && !xml && !(data.name.ns == ns!(html) && is_void(&data.name.local)) {
                    writer.push_str("</");
                    writer.push_str(&data.name.local);
                    writer.push('>');
                }
                if matches!(style, OutputStyle::Pretty) {
                    writer.push('\n');
                }

                if has_children {
                    for &child_id in children {
                        self.tree()[child_id].write_outer_html_in_style(writer, opts, nesting + 1);
                    }

                    if matches!(style, OutputStyle::Pretty) {
                        for _ in 0..nesting {
                            writer.push_str(INDENT);
                        }
                    }
                    writer.push_str("</");
                    writer.push_str(&data.name.local);
                    writer.push('>');
                    if matches!(style, OutputStyle::Pretty) {
                        writer.push('\n');
                    }
                }
            }
        }
    }
}

/// [fork] An SVG element's computed paint and text properties as a CSS declaration list, `currentcolor`
/// resolved against its `color` (usvg would read it from the attribute it no longer has).
#[cfg(feature = "svg")]
fn svg_presentation_css(style: &style::properties::ComputedValues, current_color: Option<&str>) -> String {
    use style::values::computed::Display;
    let mut css = String::new();
    let mut put = |name: &str, value: String| {
        let value = match current_color {
            Some(c) => value.replace("currentcolor", c),
            None => value,
        };
        css.push_str(name);
        css.push(':');
        css.push_str(&value);
        css.push(';');
    };
    put("fill", style.clone_fill().to_css_string());
    put("fill-opacity", style.clone_fill_opacity().to_css_string());
    put("fill-rule", style.clone_fill_rule().to_css_string());
    put("stroke", style.clone_stroke().to_css_string());
    put("stroke-width", style.clone_stroke_width().to_css_string());
    put("stroke-opacity", style.clone_stroke_opacity().to_css_string());
    put("stroke-linecap", style.clone_stroke_linecap().to_css_string());
    put("stroke-linejoin", style.clone_stroke_linejoin().to_css_string());
    put("stroke-miterlimit", style.clone_stroke_miterlimit().to_css_string());
    put("stroke-dasharray", style.clone_stroke_dasharray().to_css_string());
    put("stroke-dashoffset", style.clone_stroke_dashoffset().to_css_string());
    put("opacity", style.clone_opacity().to_css_string());
    put("visibility", style.clone_visibility().to_css_string());
    put("font-size", format!("{}px", style.clone_font_size().computed_size().px()));
    put("font-weight", style.clone_font_weight().to_css_string());
    put("font-style", style.clone_font_style().to_css_string());
    put("font-family", style.clone_font_family().to_css_string());
    if style.clone_display() == Display::None {
        put("display", "none".into());
    }
    css
}
