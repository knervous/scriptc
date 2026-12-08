//! The IDL properties of HTML elements that reflect one attribute (`link.href`, `img.alt`, `label.htmlFor`): a write sets
//! the attribute, so the document acts on it (a link loads its stylesheet, an image its file), and a read answers from
//! it. reflected.tsv lists them as a real Electron has them (native/host/scripts/reflected-properties.mjs writes it), so
//! none is kept as a plain property by mistake. Properties with more to them (value, checked, hidden, tabIndex, a
//! canvas's width, ...) are dom.rs's, which asks here last.
use std::collections::HashMap;
use std::sync::OnceLock;

use crate::objects::Value;

#[derive(Clone, Copy)]
pub enum Kind {
    Text,
    /// A URL: reads resolved against the document. With true the page's own URL when absent (a form's action).
    Url(bool),
    Number,
    /// Present or not.
    Flag,
    /// A boolean written as a word, this one for the value it does not start with (`draggable="true"`, `translate="no"`).
    Word(&'static str),
    /// One of a few words, read in lower case.
    Choice,
}

pub struct Row {
    pub attr: &'static str,
    pub kind: Kind,
    /// What it reads as when the attribute is absent.
    pub absent: Value,
}

type Rows = Vec<(Vec<&'static str>, &'static str, Kind, &'static str)>;

fn rows(name: &str) -> Option<&'static Rows> {
    static TABLE: OnceLock<HashMap<&'static str, Rows>> = OnceLock::new();
    TABLE
        .get_or_init(|| {
            let mut table = HashMap::<_, Rows>::new();
            for line in include_str!("reflected.tsv").lines() {
                let mut part = line.split('\t');
                let (Some(name), Some(attr), Some(kind), Some(absent), Some(tags)) = (part.next(), part.next(), part.next(), part.next(), part.next()) else { continue };
                let kind = match kind {
                    "text" => Kind::Text,
                    "url" | "page url" => Kind::Url(kind == "page url"),
                    "number" => Kind::Number,
                    "flag" => Kind::Flag,
                    "choice" => Kind::Choice,
                    word => Kind::Word(word.strip_prefix("word ").unwrap_or(word)),
                };
                table.entry(name).or_default().push((tags.split(' ').collect(), attr, kind, absent));
            }
            table
        })
        .get(name)
}

/// The attribute `el.name` reflects, on an element whose tag `tag` answers.
pub fn attribute(tag: impl FnOnce() -> Option<String>, name: &str) -> Option<Row> {
    let rows = rows(name)?;
    let tag = tag()?;
    let tag = tag.as_str();
    let (_, attr, kind, absent) = rows.iter().find(|r| r.0.contains(&tag)).or_else(|| rows.iter().find(|r| r.0.contains(&"*")))?;
    let absent = match *absent {
        "null" => Value::Null,
        "true" => Value::Bool(true),
        "false" => Value::Bool(false),
        text => text.parse::<f64>().map_or_else(|_| Value::Str(text.trim_matches('"').into()), Value::Number),
    };
    Some(Row { attr, kind: *kind, absent })
}
