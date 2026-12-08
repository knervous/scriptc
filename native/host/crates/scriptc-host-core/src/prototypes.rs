//! The DOM interfaces' prototypes (`Element.prototype`) and reflection over host objects.
//!
//! A host object answers its members itself, so its prototype holds nothing at run time. Programs read the prototypes to
//! reach the platform's own member past an element's (`lookup(Element.prototype, 'parentNode')` walks the chain with
//! Object.getOwnPropertyDescriptor and calls the getter on a node), to test for a method (`'matches' in
//! Element.prototype`), and to call one on another object (`Element.prototype.matches.call(el, selector)`).

use crate::objects::Value;
use crate::{dom, objects, values};

/// What an interface's prototype defines under a name.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Member {
    Method,
    Getter,
}

/// The interface `interface` inherits from; None at the chain's end (Object.prototype).
pub fn parent(interface: &str) -> Option<&'static str> {
    Some(match interface {
        "Node" | "Window" => "EventTarget",
        "Element" | "Document" | "DocumentFragment" | "CharacterData" => "Node",
        "Text" | "Comment" => "CharacterData",
        "ShadowRoot" => "DocumentFragment",
        "HTMLElement" | "SVGElement" => "Element",
        "HTMLVideoElement" | "HTMLAudioElement" => "HTMLMediaElement",
        "UIEvent" | "ClipboardEvent" => "Event",
        "MouseEvent" | "KeyboardEvent" | "FocusEvent" | "InputEvent" | "TouchEvent" => "UIEvent",
        "PointerEvent" | "WheelEvent" => "MouseEvent",
        _ if interface.starts_with("HTML") && interface.ends_with("Element") => "HTMLElement",
        _ => return None,
    })
}

/// The member `interface`'s own prototype defines as `name`, of those the host answers.
pub fn member(interface: &str, name: &str) -> Option<Member> {
    let (methods, getters): (&[&str], &[&str]) = match interface {
        "EventTarget" => (&["addEventListener", "removeEventListener", "dispatchEvent"], &[]),
        "Node" => (
            &["appendChild", "insertBefore", "removeChild", "replaceChild", "contains", "getRootNode", "hasChildNodes", "cloneNode", "isSameNode"],
            &[
                "nodeType", "nodeName", "nodeValue", "ownerDocument", "parentNode", "parentElement", "childNodes", "firstChild", "lastChild",
                "nextSibling", "previousSibling", "isConnected", "textContent", "baseURI",
            ],
        ),
        "CharacterData" => (&["remove", "before", "after", "replaceWith"], &["data", "length", "nextElementSibling", "previousElementSibling"]),
        "Text" => (&[], &["wholeText"]),
        "DocumentFragment" => (&["append", "prepend", "replaceChildren", "querySelector", "querySelectorAll"], &["children", "firstElementChild", "lastElementChild", "childElementCount"]),
        "ShadowRoot" => (&["getElementById", "elementFromPoint", "elementsFromPoint", "getSelection"], &["host", "mode", "activeElement", "innerHTML"]),
        "Element" => (
            &[
                "append", "prepend", "replaceChildren", "remove", "before", "after", "replaceWith", "setAttribute", "getAttribute", "removeAttribute",
                "hasAttribute", "toggleAttribute", "hasAttributes", "setAttributeNS", "removeAttributeNS", "getAttributeNS", "closest", "matches",
                "querySelector", "querySelectorAll", "getElementsByTagName", "getElementsByClassName", "getBoundingClientRect", "getClientRects",
                "insertAdjacentHTML", "insertAdjacentElement", "insertAdjacentText", "setPointerCapture", "releasePointerCapture",
                "hasPointerCapture", "requestPointerLock", "requestFullscreen", "webkitRequestFullscreen", "attachShadow",
            ],
            &[
                "tagName", "localName", "namespaceURI", "id", "className", "classList", "innerHTML", "outerHTML", "children", "firstElementChild",
                "lastElementChild", "nextElementSibling", "previousElementSibling", "childElementCount", "clientWidth", "clientHeight", "clientLeft",
                "clientTop", "scrollTop", "scrollLeft", "scrollWidth", "scrollHeight", "shadowRoot", "attributes",
            ],
        ),
        "HTMLElement" => (
            &["click", "focus", "blur"],
            &[
                "style", "dataset", "offsetWidth", "offsetHeight", "hidden", "title", "lang", "dir", "tabIndex", "contentEditable", "isContentEditable",
            ],
        ),
        "SVGElement" => (&["focus", "blur"], &["style", "dataset", "tabIndex"]),
        "HTMLInputElement" | "HTMLTextAreaElement" => (
            &["select", "setSelectionRange"],
            &["value", "defaultValue", "selectionStart", "selectionEnd", "selectionDirection", "maxLength", "minLength", "placeholder", "form", "type", "disabled"],
        ),
        "HTMLSelectElement" => (&["add", "item", "namedItem"], &["value", "selectedIndex", "options", "selectedOptions", "length", "multiple", "type", "form", "disabled"]),
        "HTMLOptionElement" => (&[], &["value", "text", "label", "selected", "defaultSelected", "index", "form", "disabled"]),
        "HTMLTemplateElement" => (&[], &["content"]),
        "HTMLMediaElement" => (&["play", "pause", "load", "canPlayType"], &[]),
        "Document" => (
            &[
                "createElement", "createElementNS", "createTextNode", "createComment", "createEvent", "getElementById", "querySelector", "querySelectorAll",
                "getElementsByTagName", "getElementsByClassName", "hasFocus", "exitPointerLock", "exitFullscreen", "webkitExitFullscreen", "createRange",
                "getSelection", "createDocumentFragment", "createNodeIterator", "createTreeWalker", "importNode", "adoptNode",
            ],
            &[
                "body", "head", "documentElement", "activeElement", "defaultView", "readyState", "URL", "documentURI", "compatMode", "characterSet", "title",
                "visibilityState", "hidden", "children", "fullscreenElement", "pointerLockElement", "implementation", "cookie", "referrer",
            ],
        ),
        _ => return None,
    };
    // An element method this list leaves out is still on the prototype. A lookup that finds nothing there can fail silently:
    // DOMPurify puts a function that does nothing in its place.
    let left_out = interface == "Element" && dom::ELEMENT_METHODS.contains(&name) && ["Node", "EventTarget", "HTMLElement"].iter().all(|i| member(i, name).is_none());
    if methods.contains(&name) || left_out {
        Some(Member::Method)
    } else {
        getters.contains(&name).then_some(Member::Getter)
    }
}

/// The member `name` of `interface`'s prototype or of one it inherits from.
pub fn inherited(interface: &str, name: &str) -> Option<Member> {
    let mut at = Some(interface);
    while let Some(i) = at {
        if let Some(m) = member(i, name) {
            return Some(m);
        }
        at = parent(i);
    }
    None
}

/// The most specific interface a host object implements, when it is a DOM one.
fn interface_of(r: u64) -> Option<&'static str> {
    if let Some(n) = objects::node_of(r) {
        return dom::node_interfaces(n).last().copied();
    }
    objects::aux_of(r).and_then(|a| dom::aux_interfaces(&a).last().copied())
}

/// Object.getPrototypeOf(host object): a DOM object's interface prototype, a prototype's parent, an interface's parent
/// interface. `undefined` stands for Object.prototype, which is the program's own (scr_host_island.c).
pub fn prototype_of(v: &Value) -> Result<Value, String> {
    let Value::Object(r) = v else { return Err("Object.getPrototypeOf on this host value is not supported yet".into()) };
    if let Some(interface) = objects::prototype_interface(*r) {
        return Ok(parent(interface).map_or(Value::Undefined, objects::interface_prototype));
    }
    if let Some(interface) = interface_of(*r) {
        return Ok(objects::interface_prototype(interface));
    }
    if objects::is_value(*r) && !values::is_array(*r) && !objects::is_callable(*r) {
        return Ok(Value::Undefined);
    }
    Err("Object.getPrototypeOf on this host object is not supported yet".into())
}

/// Object.getOwnPropertyDescriptor(host object, name): an interface prototype's members, a plain value's own properties.
/// A DOM object's members are its prototypes'.
pub fn own_descriptor(v: &Value, name: &str) -> Result<Value, String> {
    let Value::Object(r) = v else { return Ok(Value::Undefined) };
    let descriptor = |fields: &[(&str, Value)]| -> Result<Value, String> {
        let out = values::new_object();
        let Value::Object(o) = out else { unreachable!() };
        for (key, value) in fields {
            values::set(o, key, value.clone())?;
        }
        Ok(out)
    };
    let flags = |enumerable: bool| [("enumerable", Value::Bool(enumerable)), ("configurable", Value::Bool(true))];
    if let Some(interface) = objects::prototype_interface(*r) {
        let mut fields = match member(interface, name) {
            Some(Member::Method) => vec![("value", objects::get(*r, name)?), ("writable", Value::Bool(true))],
            Some(Member::Getter) => vec![("get", objects::getter(name)), ("set", Value::Undefined)],
            None if name == "constructor" => vec![("value", objects::get(*r, name)?), ("writable", Value::Bool(true))],
            None => return Ok(Value::Undefined),
        };
        fields.extend(flags(name != "constructor"));
        return descriptor(&fields);
    }
    if objects::is_value(*r) && values::has_own(*r, name) {
        let mut fields = vec![("value", objects::get(*r, name)?), ("writable", Value::Bool(true))];
        fields.extend(flags(true));
        return descriptor(&fields);
    }
    Ok(Value::Undefined)
}

/// What an accessor is defined on: the window or a node (one object each, whichever reference names it).
#[derive(PartialEq)]
enum Owner {
    Window,
    Node(dom::NodeId),
}

fn owner(kind: &objects::Kind) -> Option<Owner> {
    match kind {
        objects::Kind::Window => Some(Owner::Window),
        objects::Kind::Node(n) => Some(Owner::Node(*n)),
        _ => None,
    }
}

type Accessor = (Owner, String, (Value, Value));

thread_local! {
    /// The accessors defined on page objects, with their getter and setter (held; `undefined` for a missing one).
    static ACCESSORS: std::cell::RefCell<Vec<Accessor>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// The getter and setter a program defined for `name` on this object.
pub fn accessor(kind: &objects::Kind, name: &str) -> Option<(Value, Value)> {
    ACCESSORS.with(|a| {
        let a = a.borrow();
        if a.is_empty() {
            return None;
        }
        let of = owner(kind)?;
        a.iter().find(|(o, n, _)| *o == of && n == name).map(|(_, _, pair)| pair.clone())
    })
}

/// Object.defineProperty(host object, name, [value, get, set]), the descriptor's parts as the runtime passes them. Its
/// flags (enumerable, writable, configurable) are not kept.
pub fn define(target: &Value, name: &str, [value, get, set]: [Value; 3]) -> Result<Value, String> {
    let Value::Object(r) = target else { return Err("Object.defineProperty called on non-object".into()) };
    if matches!((&get, &set), (Value::Undefined, Value::Undefined)) {
        objects::set(*r, name, value)?;
        return Ok(target.clone());
    }
    let of = objects::kind_of(*r).as_ref().and_then(owner).ok_or("Object.defineProperty of an accessor on this host object is not supported yet")?;
    values::retain_value(&get);
    values::retain_value(&set);
    let old = ACCESSORS.with(|a| {
        let mut a = a.borrow_mut();
        let old = a.iter().position(|(o, n, _)| *o == of && n == name).map(|i| a.swap_remove(i).2);
        a.push((of, name.into(), (get, set)));
        old
    });
    if let Some((g, s)) = old {
        values::release_value(g);
        values::release_value(s);
    }
    Ok(target.clone())
}
