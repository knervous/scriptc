//! `XMLHttpRequest`, carried by the page's fetch() (modules.rs), so a scheme the layer serves, a file and the network
//! answer it as they answer fetch. Asynchronous only: `open(method, url, false)` throws. Its events: readystatechange,
//! loadstart, progress (once, with the whole body), load, error, abort, loadend, to the `on...` properties and the
//! listeners. responseType: text, json, arraybuffer, blob. Not carried: `timeout` (kept, never fires), upload progress,
//! responseXML, overrideMimeType's effect.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use crate::objects::{self, Value};
use crate::values;

#[derive(Default)]
pub struct Xhr {
    /// Its object (not held: it is held while a request is in flight).
    object: Cell<u64>,
    state: Cell<u8>,
    method: RefCell<String>,
    url: RefCell<String>,
    headers: RefCell<Vec<(String, String)>>,
    response_type: RefCell<String>,
    status: Cell<u16>,
    status_text: RefCell<String>,
    response_url: RefCell<String>,
    response_headers: RefCell<Vec<(String, String)>>,
    body: RefCell<Vec<u8>>,
    /// The response as its type reads it, made once (held).
    response: RefCell<Option<Value>>,
    /// The request in flight: an answer of an older one is dropped.
    turn: Cell<u32>,
    sent: Cell<bool>,
    timeout: Cell<f64>,
    credentials: Cell<bool>,
    handlers: RefCell<Vec<(String, u64)>>,
    listeners: RefCell<Vec<(String, u64)>>,
    upload: Cell<u64>,
}

const EVENTS: &[&str] = &["readystatechange", "loadstart", "progress", "load", "error", "abort", "timeout", "loadend"];
pub const METHODS: &[&str] = &["open", "send", "abort", "setRequestHeader", "getResponseHeader", "getAllResponseHeaders", "overrideMimeType", "addEventListener", "removeEventListener"];

fn invalid_state(method: &str, why: &str) -> String {
    crate::abi::throw(values::new_error("InvalidStateError", &format!("Failed to execute '{method}' on 'XMLHttpRequest': {why}")))
}

/// UNSENT, OPENED, HEADERS_RECEIVED, LOADING, DONE (of the constructor and of each instance).
pub fn constant(name: &str) -> Option<Value> {
    let at = ["UNSENT", "OPENED", "HEADERS_RECEIVED", "LOADING", "DONE"].iter().position(|c| *c == name)?;
    Some(Value::Number(at as f64))
}

impl Xhr {
    pub fn set_object(&self, r: u64) {
        self.object.set(r);
    }

    pub fn freed(&self) {
        self.object.set(0);
        self.clear_response();
        for (_, c) in self.handlers.borrow_mut().drain(..).chain(self.listeners.borrow_mut().drain(..)) {
            crate::abi::closure_release(c);
        }
        if self.upload.get() != 0 {
            objects::release(self.upload.replace(0));
        }
    }

    fn clear_response(&self) {
        self.body.borrow_mut().clear();
        if let Some(v) = self.response.borrow_mut().take() {
            values::release_value(v);
        }
    }

    fn reset(&self) {
        self.clear_response();
        self.status.set(0);
        self.status_text.borrow_mut().clear();
        self.response_url.borrow_mut().clear();
        self.response_headers.borrow_mut().clear();
    }

    /// Fires `kind`: the `on...` property's function, then the listeners.
    fn fire(&self, kind: &str, loaded: usize) {
        let calls: Vec<u64> = [&self.handlers, &self.listeners]
            .iter()
            .flat_map(|l| l.borrow().iter().filter(|(k, _)| k == kind).map(|(_, c)| *c).collect::<Vec<_>>())
            .collect();
        if calls.is_empty() {
            return;
        }
        let event = values::new_object();
        if let Value::Object(e) = event {
            let mut fields = vec![("type", Value::Str(kind.into())), ("target", Value::Object(self.object.get())), ("currentTarget", Value::Object(self.object.get()))];
            if kind != "readystatechange" {
                let total = self.response_headers.borrow().iter().any(|(n, _)| n.eq_ignore_ascii_case("content-length"));
                fields.extend([("loaded", Value::Number(loaded as f64)), ("total", Value::Number(if total { loaded as f64 } else { 0.0 })), ("lengthComputable", Value::Bool(total))]);
            }
            for (name, v) in fields {
                let _ = values::set(e, name, v);
            }
        }
        for c in calls {
            crate::abi::closure_retain(c);
            let threw = crate::abi::call_closure(c, std::slice::from_ref(&event)).is_err();
            crate::abi::closure_release(c);
            if threw {
                // A listener's exception is reported, as an event listener's is, and the rest still run.
                crate::dom::report_exception("an XMLHttpRequest listener");
            }
        }
    }

    fn enter(&self, state: u8) {
        self.state.set(state);
        self.fire("readystatechange", 0);
    }

    /// The request over without an answer.
    fn failed(&self, kind: &str) {
        self.reset();
        self.sent.set(false);
        self.enter(4);
        self.fire(kind, 0);
        self.fire("loadend", 0);
    }
}

pub fn get(x: &Rc<Xhr>, name: &str) -> Option<Value> {
    if let Some(c) = constant(name) {
        return Some(c);
    }
    if let Some(kind) = name.strip_prefix("on").filter(|k| EVENTS.contains(k)) {
        return Some(x.handlers.borrow().iter().find(|(k, _)| k == kind).map_or(Value::Null, |(_, c)| Value::Closure(*c)));
    }
    Some(match name {
        "readyState" => Value::Number(f64::from(x.state.get())),
        "status" => Value::Number(f64::from(x.status.get())),
        "statusText" => Value::Str(x.status_text.borrow().clone()),
        "responseURL" => Value::Str(x.response_url.borrow().clone()),
        "responseType" => Value::Str(x.response_type.borrow().clone()),
        "responseXML" => Value::Null,
        "timeout" => Value::Number(x.timeout.get()),
        "withCredentials" => Value::Bool(x.credentials.get()),
        "responseText" => match x.response_type.borrow().as_str() {
            "" | "text" => Value::Str(String::from_utf8_lossy(&x.body.borrow()).into_owned()),
            _ => return None,
        },
        "response" => response(x),
        "upload" => {
            if x.upload.get() == 0 {
                let Value::Object(r) = values::new_object() else { return None };
                objects::retain(r);
                x.upload.set(r);
            }
            Value::Object(x.upload.get())
        }
        _ => return None,
    })
}

/// `response`: the body as responseType asks; null until the request is done (text reads what there is).
fn response(x: &Xhr) -> Value {
    let kind = x.response_type.borrow().clone();
    if matches!(kind.as_str(), "" | "text") {
        return Value::Str(String::from_utf8_lossy(&x.body.borrow()).into_owned());
    }
    if x.state.get() != 4 || x.status.get() == 0 {
        return Value::Null;
    }
    if let Some(v) = x.response.borrow().as_ref() {
        return v.clone();
    }
    let body = x.body.borrow().clone();
    let v = match kind.as_str() {
        "json" => values::json_parse(&[Value::Str(String::from_utf8_lossy(&body).into_owned())]).unwrap_or(Value::Null),
        "arraybuffer" => values::new_bytes(values::U8, body),
        "blob" => {
            let kind = x.response_headers.borrow().iter().find(|(n, _)| n.eq_ignore_ascii_case("content-type")).map(|(_, v)| v.clone()).unwrap_or_default();
            objects::new_blob(crate::streams::Blob { bytes: Rc::new(body), kind, file: None })
        }
        _ => Value::Null,
    };
    values::retain_value(&v);
    *x.response.borrow_mut() = Some(v.clone());
    v
}

pub fn set(x: &Xhr, name: &str, value: &Value) -> Result<(), String> {
    if let Some(kind) = name.strip_prefix("on").filter(|k| EVENTS.contains(k)) {
        let mut handlers = x.handlers.borrow_mut();
        let old = handlers.iter().position(|(k, _)| k == kind).map(|i| handlers.remove(i).1);
        if let Value::Closure(c) = value {
            crate::abi::closure_retain(*c);
            handlers.push((kind.into(), *c));
        }
        drop(handlers);
        if let Some(c) = old {
            crate::abi::closure_release(c);
        }
        return Ok(());
    }
    match name {
        "responseType" => {
            let kind = objects::to_display(value);
            // A name the platform does not have leaves the property as it was.
            if matches!(kind.as_str(), "" | "text" | "json" | "arraybuffer" | "blob" | "document") {
                *x.response_type.borrow_mut() = kind;
            }
        }
        "timeout" => x.timeout.set(values::to_number(value)),
        "withCredentials" => x.credentials.set(values::truthy(value)),
        // Read-only members ignore the write.
        _ => {}
    }
    Ok(())
}

pub fn call(x: &Rc<Xhr>, name: &str, args: &[Value]) -> Result<Value, String> {
    let text = |i: usize| args.get(i).map(objects::to_display).unwrap_or_default();
    match name {
        "open" => {
            if matches!(args.get(2), Some(Value::Bool(false))) {
                return Err(crate::abi::throw(values::new_error("InvalidAccessError", "Failed to execute 'open' on 'XMLHttpRequest': a synchronous request is not supported here; make it asynchronous")));
            }
            let raw = match args.get(1) {
                Some(u) => objects::url_href(u).unwrap_or_else(|| objects::to_display(u)),
                None => String::new(),
            };
            let Ok(url) = crate::modules::page().join(&raw) else {
                return Err(crate::abi::throw(values::new_error("SyntaxError", "Failed to execute 'open' on 'XMLHttpRequest': Invalid URL")));
            };
            x.turn.set(x.turn.get() + 1);
            x.reset();
            x.sent.set(false);
            x.headers.borrow_mut().clear();
            *x.method.borrow_mut() = text(0).to_ascii_uppercase();
            *x.url.borrow_mut() = url.to_string();
            if x.state.get() != 1 {
                x.enter(1);
            }
        }
        "setRequestHeader" => {
            if x.state.get() != 1 || x.sent.get() {
                return Err(invalid_state(name, "The object's state must be OPENED."));
            }
            let (name, value) = (text(0), text(1).trim().to_string());
            let mut headers = x.headers.borrow_mut();
            match headers.iter_mut().find(|(n, _)| n.eq_ignore_ascii_case(&name)) {
                Some((_, v)) => *v = format!("{v}, {value}"),
                None => headers.push((name, value)),
            }
        }
        "send" => {
            if x.state.get() != 1 || x.sent.get() {
                return Err(invalid_state(name, "The object's state must be OPENED."));
            }
            return send(x, args.first());
        }
        "abort" => {
            x.turn.set(x.turn.get() + 1);
            if x.sent.get() && x.state.get() != 4 {
                x.failed("abort");
            }
            if x.state.get() == 4 {
                x.reset();
                x.state.set(0);
            }
        }
        "getResponseHeader" => {
            let name = text(0);
            let found: Vec<String> = x.response_headers.borrow().iter().filter(|(n, _)| n.eq_ignore_ascii_case(&name)).map(|(_, v)| v.clone()).collect();
            return Ok(if found.is_empty() { Value::Null } else { Value::Str(found.join(", ")) });
        }
        "getAllResponseHeaders" => {
            let mut lines: Vec<String> = x.response_headers.borrow().iter().map(|(n, v)| format!("{}: {v}\r\n", n.to_ascii_lowercase())).collect();
            lines.sort();
            return Ok(Value::Str(lines.concat()));
        }
        "overrideMimeType" => {}
        "addEventListener" | "removeEventListener" => {
            if let Some(Value::Closure(c)) = args.get(1) {
                let kind = text(0);
                let mut listeners = x.listeners.borrow_mut();
                let at = listeners.iter().position(|(k, l)| *k == kind && l == c);
                match (name == "addEventListener", at) {
                    (true, None) => {
                        crate::abi::closure_retain(*c);
                        listeners.push((kind, *c));
                    }
                    (false, Some(i)) => {
                        listeners.remove(i);
                        crate::abi::closure_release(*c);
                    }
                    _ => {}
                }
            }
        }
        _ => return Err(format!("XMLHttpRequest.{name} is not a function")),
    }
    Ok(Value::Undefined)
}

fn send(x: &Rc<Xhr>, body: Option<&Value>) -> Result<Value, String> {
    let method = x.method.borrow().clone();
    let init = values::new_object();
    let Value::Object(init_ref) = init else { return Ok(Value::Undefined) };
    let headers = objects::new_headers(x.headers.borrow().clone());
    values::set(init_ref, "method", Value::Str(method.clone()))?;
    values::set(init_ref, "headers", headers)?;
    if x.credentials.get() {
        values::set(init_ref, "credentials", Value::Str("include".into()))?;
    }
    if let Some(b) = body.filter(|b| !matches!(b, Value::Null | Value::Undefined)).filter(|_| !matches!(method.as_str(), "GET" | "HEAD")) {
        values::set(init_ref, "body", b.clone())?;
    }
    x.sent.set(true);
    let turn = x.turn.get();
    // In flight, its object is held: the page may keep only the listeners.
    let held = x.object.get();
    objects::retain(held);
    x.fire("loadstart", 0);
    let answer = crate::modules::fetch_global(&[Value::Str(x.url.borrow().clone()), init]);
    let Value::Object(promise) = answer else { return Ok(Value::Undefined) };
    let x = x.clone();
    values::on_settled(promise, move |rejected, v| {
        let Some(r) = objects::response_of(v).filter(|_| !rejected) else {
            if x.turn.get() == turn {
                x.failed("error");
            }
            objects::release(held);
            return;
        };
        let (status, status_text, url, headers, body) = crate::modules::take_parts(&r);
        let done = move |bytes: Result<Vec<u8>, String>| {
            if x.turn.get() == turn {
                match bytes {
                    Ok(bytes) => {
                        x.status.set(status);
                        *x.status_text.borrow_mut() = status_text;
                        *x.response_url.borrow_mut() = if url.is_empty() { x.url.borrow().clone() } else { url };
                        *x.response_headers.borrow_mut() = headers;
                        x.enter(2);
                        let n = bytes.len();
                        if x.turn.get() == turn {
                            *x.body.borrow_mut() = bytes;
                            x.enter(3);
                        }
                        // A listener that aborted or opened again ends this request's events.
                        for kind in ["progress", "readystatechange", "load", "loadend"] {
                            if x.turn.get() != turn {
                                break;
                            }
                            if kind == "readystatechange" {
                                x.sent.set(false);
                                x.enter(4);
                            } else {
                                x.fire(kind, n);
                            }
                        }
                    }
                    Err(_) => x.failed("error"),
                }
            }
            objects::release(held);
        };
        match body {
            Some(b) => b.then(done),
            None => done(Ok(Vec::new())),
        }
    });
    Ok(Value::Undefined)
}
