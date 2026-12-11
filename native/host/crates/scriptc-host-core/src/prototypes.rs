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
        "UIEvent" | "ClipboardEvent" | "SubmitEvent" | "AnimationPlaybackEvent" => "Event",
        "Animation" => "EventTarget",
        "CSSTransition" | "CSSAnimation" => "Animation",
        "KeyframeEffect" => "AnimationEffect",
        "DocumentTimeline" => "AnimationTimeline",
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
                "hasPointerCapture", "requestPointerLock", "requestFullscreen", "webkitRequestFullscreen", "attachShadow", "animate", "getAnimations",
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
        "HTMLInputElement" => (
            &["select", "setSelectionRange", "checkValidity", "reportValidity", "setCustomValidity"],
            &[
                "value", "defaultValue", "checked", "defaultChecked", "selectionStart", "selectionEnd", "selectionDirection", "maxLength", "minLength",
                "placeholder", "form", "type", "disabled", "required", "readOnly", "willValidate",
            ],
        ),
        "HTMLTextAreaElement" => (
            &["select", "setSelectionRange", "checkValidity", "reportValidity", "setCustomValidity"],
            &[
                "value", "defaultValue", "selectionStart", "selectionEnd", "selectionDirection", "maxLength", "minLength", "placeholder", "form", "type",
                "disabled", "required", "readOnly", "willValidate",
            ],
        ),
        "HTMLSelectElement" => (
            &["add", "item", "namedItem", "checkValidity", "reportValidity", "setCustomValidity"],
            &["value", "selectedIndex", "options", "selectedOptions", "length", "multiple", "type", "form", "disabled", "willValidate"],
        ),
        "HTMLButtonElement" => (&["checkValidity", "reportValidity", "setCustomValidity"], &["willValidate"]),
        "HTMLFormElement" => (&["submit", "requestSubmit", "checkValidity", "reportValidity"], &[]),
        "SubmitEvent" => (&[], &["submitter"]),
        "Animation" => (
            &["play", "pause", "finish", "cancel", "reverse", "updatePlaybackRate", "persist", "commitStyles"],
            &["id", "effect", "timeline", "startTime", "currentTime", "playbackRate", "playState", "replaceState", "pending", "ready", "finished", "onfinish", "oncancel", "onremove"],
        ),
        "CSSTransition" => (&[], &["transitionProperty"]),
        "CSSAnimation" => (&[], &["animationName"]),
        "AnimationEffect" => (&["getTiming", "getComputedTiming"], &[]),
        "KeyframeEffect" => (&["getKeyframes"], &["target", "pseudoElement", "composite", "iterationComposite"]),
        "AnimationTimeline" => (&[], &["currentTime"]),
        "AnimationPlaybackEvent" => (&[], &["currentTime", "timelineTime"]),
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

/// The accessors an interface's prototype defines without a setter (each interface's own; the others have one).
fn read_only(interface: &str, name: &str) -> bool {
    let names: &[&str] = match interface {
        "Node" => &[
            "nodeType", "nodeName", "ownerDocument", "parentNode", "parentElement", "childNodes", "firstChild", "lastChild", "nextSibling",
            "previousSibling", "isConnected", "baseURI",
        ],
        "CharacterData" => &["length", "nextElementSibling", "previousElementSibling"],
        "Text" => &["wholeText"],
        "DocumentFragment" => &["children", "firstElementChild", "lastElementChild", "childElementCount"],
        "ShadowRoot" => &["host", "mode", "activeElement"],
        // classList and style forward a write to their value in a browser; the host takes neither.
        "Element" => &[
            "tagName", "localName", "namespaceURI", "classList", "children", "firstElementChild", "lastElementChild", "nextElementSibling",
            "previousElementSibling", "childElementCount", "clientWidth", "clientHeight", "clientLeft", "clientTop", "scrollWidth", "scrollHeight",
            "shadowRoot", "attributes",
        ],
        "HTMLElement" => &["style", "dataset", "offsetWidth", "offsetHeight", "isContentEditable"],
        "SVGElement" => &["style", "dataset"],
        "HTMLInputElement" => &["form", "willValidate"],
        "HTMLTextAreaElement" => &["form", "type", "willValidate"],
        "HTMLSelectElement" => &["options", "selectedOptions", "type", "form", "willValidate"],
        "HTMLButtonElement" => &["willValidate"],
        "SubmitEvent" => &["submitter"],
        "HTMLOptionElement" => &["index", "form"],
        "HTMLTemplateElement" => &["content"],
        "Document" => &[
            "body", "head", "documentElement", "activeElement", "defaultView", "readyState", "URL", "documentURI", "compatMode", "characterSet",
            "visibilityState", "hidden", "children", "fullscreenElement", "pointerLockElement", "implementation", "referrer",
        ],
        _ => &[],
    };
    names.contains(&name)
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
pub(crate) fn interface_of(r: u64) -> Option<&'static str> {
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

/// Object.getOwnPropertyDescriptor(host object, name): an interface prototype's members (an accessor's setter where the
/// interface has one: React's value tracker requires both), a plain value's own properties, and what the program defined
/// on a node or the window (an accessor, or a property it set). A DOM object's other members are its prototypes'.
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
            Some(Member::Getter) => {
                let defined_by = std::iter::successors(Some(interface), |i| parent(i)).find(|i| member(i, name).is_some()).unwrap_or(interface);
                vec![("get", objects::getter(name)), ("set", if read_only(defined_by, name) { Value::Undefined } else { objects::setter(name) })]
            }
            None if name == "constructor" => vec![("value", objects::get(*r, name)?), ("writable", Value::Bool(true))],
            None => return Ok(Value::Undefined),
        };
        fields.extend(flags(name != "constructor"));
        return descriptor(&fields);
    }
    if let Some((get, set, enumerable)) = objects::kind_of(*r).as_ref().and_then(|k| own_accessor(k, name)) {
        let mut fields = vec![("get", get), ("set", set)];
        fields.extend(flags(enumerable));
        return descriptor(&fields);
    }
    if objects::has_own(*r, name) {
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

/// An accessor the program defined: its owner, name, getter and setter (held; `undefined` for a missing one) and
/// whether it is enumerable.
struct Accessor {
    of: Owner,
    name: String,
    pair: (Value, Value),
    enumerable: bool,
}

thread_local! {
    /// The accessors defined on page objects.
    static ACCESSORS: std::cell::RefCell<Vec<Accessor>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// The getter and setter a program defined for `name` on this object.
pub fn accessor(kind: &objects::Kind, name: &str) -> Option<(Value, Value)> {
    own_accessor(kind, name).map(|(g, s, _)| (g, s))
}

/// The getter, setter and enumerability of the accessor a program defined for `name` on this object.
fn own_accessor(kind: &objects::Kind, name: &str) -> Option<(Value, Value, bool)> {
    ACCESSORS.with(|a| {
        let a = a.borrow();
        if a.is_empty() {
            return None;
        }
        let of = owner(kind)?;
        a.iter().find(|x| x.of == of && x.name == name).map(|x| (x.pair.0.clone(), x.pair.1.clone(), x.enumerable))
    })
}

/// The names of the accessors a program defined on this object, with whether each is enumerable.
pub fn accessor_names(kind: &objects::Kind) -> Vec<(String, bool)> {
    let Some(of) = owner(kind) else { return Vec::new() };
    ACCESSORS.with(|a| a.borrow().iter().filter(|x| x.of == of).map(|x| (x.name.clone(), x.enumerable)).collect())
}

/// `delete o[name]` of an accessor the program defined: gone, so the platform's member answers again. True when there
/// was one.
pub fn remove_accessor(kind: &objects::Kind, name: &str) -> bool {
    let Some(of) = owner(kind) else { return false };
    let old = ACCESSORS.with(|a| {
        let mut a = a.borrow_mut();
        a.iter().position(|x| x.of == of && x.name == name).map(|i| a.swap_remove(i))
    });
    let Some(old) = old else { return false };
    values::release_value(old.pair.0);
    values::release_value(old.pair.1);
    true
}

/// What a descriptor holds, as the runtime reports it (scr_host_island.c hi_dynjs_define): the parts present and the
/// flags given. A runtime that reports none passes `undefined`: a part is then present when it is not `undefined`.
pub mod has {
    pub const VALUE: u32 = 1;
    pub const GET: u32 = 2;
    pub const SET: u32 = 4;
    pub const ENUMERABLE: u32 = 8;
    pub const ENUMERABLE_TRUE: u32 = 16;
}

/// Object.defineProperty(host object, name, [value, get, set], parts): the descriptor's parts as the runtime passes them
/// (`parts`: [`has`]'s bits, None from a runtime that reports none). An accessor on a node or the window is kept with its
/// enumerability, and a part a redefinition leaves out keeps its value (`{ enumerable }` alone changes only that, as
/// React's value tracker redefines it). A value replaces an accessor. Writable and configurable are not kept.
pub fn define(target: &Value, name: &str, [value, get, set]: [Value; 3], parts: Option<u32>) -> Result<Value, String> {
    let Value::Object(r) = target else { return Err("Object.defineProperty called on non-object".into()) };
    let parts = parts.unwrap_or_else(|| {
        let mut p = 0;
        if !matches!(value, Value::Undefined) || matches!((&get, &set), (Value::Undefined, Value::Undefined)) {
            p |= has::VALUE;
        }
        if !matches!(get, Value::Undefined) {
            p |= has::GET;
        }
        if !matches!(set, Value::Undefined) {
            p |= has::SET;
        }
        p
    });
    let kind = objects::kind_of(*r);
    let existing = kind.as_ref().and_then(|k| own_accessor(k, name));
    if parts & (has::GET | has::SET) == 0 {
        if parts & has::VALUE == 0 {
            // Only flags: an accessor keeps its parts and takes the flag; anything else stays as it is.
            if let (Some(of), Some(_)) = (kind.as_ref().and_then(owner), &existing)
                && parts & has::ENUMERABLE != 0
            {
                ACCESSORS.with(|a| {
                    if let Some(x) = a.borrow_mut().iter_mut().find(|x| x.of == of && x.name == name) {
                        x.enumerable = parts & has::ENUMERABLE_TRUE != 0;
                    }
                });
            } else if existing.is_none() && !objects::has_own(*r, name) {
                objects::set(*r, name, Value::Undefined)?;
            }
            return Ok(target.clone());
        }
        if let Some(k) = &kind {
            remove_accessor(k, name);
        }
        objects::set(*r, name, value)?;
        return Ok(target.clone());
    }
    let of = kind.as_ref().and_then(owner).ok_or("Object.defineProperty of an accessor on this host object is not supported yet")?;
    let (old_get, old_set, old_enumerable) = existing.unwrap_or((Value::Undefined, Value::Undefined, false));
    let get = if parts & has::GET != 0 { get } else { old_get };
    let set = if parts & has::SET != 0 { set } else { old_set };
    let enumerable = if parts & has::ENUMERABLE != 0 { parts & has::ENUMERABLE_TRUE != 0 } else { old_enumerable };
    values::retain_value(&get);
    values::retain_value(&set);
    let old = ACCESSORS.with(|a| {
        let mut a = a.borrow_mut();
        let old = a.iter().position(|x| x.of == of && x.name == name).map(|i| a.swap_remove(i).pair);
        a.push(Accessor { of, name: name.into(), pair: (get, set), enumerable });
        old
    });
    if let Some(objects::Kind::Node(n)) = kind {
        dom::keep_key(n, name);
    }
    if let Some((g, s)) = old {
        values::release_value(g);
        values::release_value(s);
    }
    Ok(target.clone())
}
