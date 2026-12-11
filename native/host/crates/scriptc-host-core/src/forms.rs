//! Form submission and constraint validation for the page, as HTML defines them: a form's `submit()`,
//! `requestSubmit(submitter)`, `checkValidity()` and `reportValidity()`; its controls' `checkValidity()`,
//! `reportValidity()`, `setCustomValidity()` and `willValidate`; and the `submit` event a submission fires, a
//! SubmitEvent whose `submitter` is the button that submitted (null for the form itself).
//!
//! A submission validates the form first (its controls' `invalid` events, the first control nobody handled focused)
//! unless the form has `novalidate` or the submitter `formnovalidate`, then fires `submit`. A page's form natively has
//! nowhere to navigate, so a submission no listener cancels ends there, and `submit()`, which fires neither, does nothing.
//!
//! The constraints checked: a custom error, a required value missing (text-like inputs, textareas, checkboxes, radio
//! groups, file inputs, selects with a placeholder option), an email or URL that is not one, and a number's
//! `min`, `max` and `step`. A `pattern`, and the range of a date or time input, are refused when they would decide.
//! `minlength` and `maxlength` only constrain what a user typed in a browser and are not checked.
use super::*;

/// HTMLFormElement's methods this module answers.
pub const FORM_METHODS: &[&str] = &["submit", "requestSubmit", "checkValidity", "reportValidity"];
/// The constraint validation methods of a form control (input, select, textarea, button).
pub const CONTROL_METHODS: &[&str] = &["checkValidity", "reportValidity", "setCustomValidity"];

thread_local! {
    /// Each control's custom validity message (setCustomValidity); a control without one has no entry.
    static CUSTOM: RefCell<HashMap<NodeId, String>> = RefCell::new(HashMap::new());
    /// The forms firing their submission events now: a requestSubmit from one of their listeners does nothing.
    static FIRING: RefCell<Vec<NodeId>> = const { RefCell::new(Vec::new()) };
}

fn is_control(d: &Dom, n: NodeId) -> bool {
    matches!(d.tag(n).as_deref(), Some("input" | "select" | "textarea" | "button"))
}

fn input_type(d: &Dom, n: NodeId) -> String {
    d.read_attr(n, "type").map(|t| t.to_ascii_lowercase()).unwrap_or_else(|| "text".into())
}

pub fn has_method(n: NodeId, name: &str) -> bool {
    match tag_of(n).as_deref() {
        Some("form") => FORM_METHODS.contains(&name),
        Some("input" | "select" | "textarea" | "button") => CONTROL_METHODS.contains(&name),
        _ => false,
    }
}

/// `willValidate`: whether the control is a candidate for constraint validation.
pub(super) fn get(d: &Dom, n: NodeId, name: &str) -> Option<Value> {
    (name == "willValidate" && is_control(d, n)).then(|| Value::Bool(candidate(d, n)))
}

/// A control constraint validation looks at: not disabled, not read-only, not in a datalist, and not a hidden, reset or
/// plain button input, nor a reset or plain button.
fn candidate(d: &Dom, n: NodeId) -> bool {
    if !is_control(d, n) || disabled_control(d, n) {
        return false;
    }
    let mut at = d.parent(n);
    while let Some(p) = at {
        if d.tag(p).as_deref() == Some("datalist") {
            return false;
        }
        at = d.parent(p);
    }
    match d.tag(n).as_deref() {
        Some("input") => {
            let ty = input_type(d, n);
            let read_only = d.read_attr(n, "readonly").is_some()
                && matches!(ty.as_str(), "text" | "search" | "url" | "tel" | "email" | "password" | "date" | "month" | "week" | "time" | "datetime-local" | "number");
            !matches!(ty.as_str(), "hidden" | "reset" | "button") && !read_only
        }
        Some("textarea") => d.read_attr(n, "readonly").is_none(),
        Some("button") => text_field::is_submit_button(d, n),
        _ => true,
    }
}

/// Whether a candidate control fails a constraint; Err when deciding needs a constraint this host does not check.
fn suffers(d: &Dom, n: NodeId) -> Result<bool, String> {
    if CUSTOM.with(|c| c.borrow().get(&n).is_some_and(|m| !m.is_empty())) {
        return Ok(true);
    }
    let required = d.read_attr(n, "required").is_some();
    match d.tag(n).as_deref() {
        Some("textarea") => Ok(required && text_field::value(d, n).is_empty()),
        Some("select") => Ok(required && select_missing(d, n)),
        Some("input") => {
            let ty = input_type(d, n);
            match ty.as_str() {
                "checkbox" => Ok(required && !text_field::is_checked(d, n)),
                "radio" => {
                    let group = text_field::radio_group(d, n);
                    Ok(group.iter().any(|r| d.read_attr(*r, "required").is_some()) && !group.iter().any(|r| text_field::is_checked(d, *r)))
                }
                // No file is ever chosen natively.
                "file" => Ok(required),
                "submit" | "image" | "range" | "color" => Ok(false),
                "date" | "month" | "week" | "time" | "datetime-local" => {
                    if ["required", "min", "max", "step"].iter().any(|a| d.read_attr(n, a).is_some()) {
                        return Err(format!("scriptc: constraint validation of an <input type={ty}> (its required, min, max or step) is not supported natively yet"));
                    }
                    Ok(false)
                }
                _ => {
                    let value = text_field::value(d, n);
                    let value = if ty == "number" && parse_number(&value).is_none() { String::new() } else { value };
                    if value.is_empty() {
                        return Ok(required);
                    }
                    if d.read_attr(n, "pattern").is_some() {
                        return Err(format!("scriptc: an <input> pattern attribute's constraint is not checked natively yet (the value {value:?})"));
                    }
                    Ok(match ty.as_str() {
                        "email" => {
                            if d.read_attr(n, "multiple").is_some() {
                                value.split(',').any(|one| !valid_email(one.trim()))
                            } else {
                                !valid_email(value.trim())
                            }
                        }
                        "url" => url::Url::parse(value.trim()).is_err(),
                        "number" => number_mismatch(d, n, parse_number(&value).unwrap_or(0.0)),
                        _ => false,
                    })
                }
            }
        }
        _ => Ok(false),
    }
}

/// A number as HTML's valid floating-point number parses it.
fn parse_number(s: &str) -> Option<f64> {
    let t = s.trim();
    if t.is_empty() || t.starts_with('+') || t.ends_with('.') || t.starts_with('.') && t.len() == 1 {
        return None;
    }
    t.parse::<f64>().ok().filter(|x| x.is_finite())
}

/// A number input's range and step: under `min`, over `max`, or off the steps from `min` (else the default value).
fn number_mismatch(d: &Dom, n: NodeId, v: f64) -> bool {
    let attr = |a: &str| d.read_attr(n, a).and_then(|s| parse_number(&s));
    let (min, max) = (attr("min"), attr("max"));
    if min.is_some_and(|m| v < m) || max.is_some_and(|m| v > m) {
        return true;
    }
    let step = match d.read_attr(n, "step") {
        Some(s) if s.trim().eq_ignore_ascii_case("any") => return false,
        Some(s) => parse_number(&s).filter(|x| *x > 0.0).unwrap_or(1.0),
        None => 1.0,
    };
    let base = min.or_else(|| attr("value")).unwrap_or(0.0);
    let q = (v - base) / step;
    (q - q.round()).abs() > 1e-9 * q.abs().max(1.0)
}

/// HTML's valid email address: a local part of its characters, `@`, then labels of letters, digits and inner hyphens.
fn valid_email(s: &str) -> bool {
    let Some((local, domain)) = s.split_once('@') else { return false };
    let local_ok = !local.is_empty() && local.chars().all(|c| c.is_ascii_alphanumeric() || ".!#$%&'*+/=?^_`{|}~-".contains(c));
    let label_ok = |l: &str| {
        !l.is_empty() && l.len() <= 63 && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') && !l.starts_with('-') && !l.ends_with('-')
    };
    local_ok && domain.split('.').all(label_ok)
}

/// A required select's value is missing when no option is selected, or only its placeholder option (a first option
/// with an empty value, the select's own child, in a single-line select that takes one choice).
fn select_missing(d: &Dom, n: NodeId) -> bool {
    let selected = d.doc.selected_options(n);
    if selected.is_empty() {
        return true;
    }
    let one_line = d.read_attr(n, "size").and_then(|s| s.trim().parse::<u32>().ok()).is_none_or(|s| s <= 1);
    if d.read_attr(n, "multiple").is_some() || !one_line {
        return false;
    }
    let placeholder = d.doc.select_options(n).first().copied().filter(|o| {
        d.parent(*o) == Some(n) && d.read_attr(*o, "value").unwrap_or_else(|| d.doc.option_text(*o)).is_empty()
    });
    placeholder.is_some_and(|p| selected == [p])
}

/// The candidates among `form`'s controls (tree order) that fail a constraint.
fn invalid_controls(form: NodeId) -> Result<Vec<NodeId>, String> {
    with_quiet(|d| {
        let mut out = Vec::new();
        for n in text_field::descendants(d, d.root()) {
            if is_control(d, n) && text_field::form_of(d, n) == Some(form) && candidate(d, n) && suffers(d, n)? {
                out.push(n);
            }
        }
        Ok(out)
    })
}

/// `invalid` at each control (cancelable, not bubbling); the ones no listener canceled.
fn fire_invalid(controls: &[NodeId]) -> Result<Vec<NodeId>, String> {
    let mut unhandled = Vec::new();
    for &n in controls {
        let ev = with(|d| d.new_event("invalid", false, true, true));
        if fire(Target::Node(n), ev)? {
            unhandled.push(n);
        }
    }
    Ok(unhandled)
}

/// Validates `form`'s controls; reporting (`reportValidity`, a submission), the first control nobody handled is
/// focused, as a browser focuses it to show its message. True when every control satisfies its constraints.
fn validate_form(form: NodeId, report: bool) -> Result<bool, String> {
    let invalid = invalid_controls(form)?;
    let unhandled = fire_invalid(&invalid)?;
    if report && let Some(first) = unhandled.first() {
        super::call(*first, "focus", &[])?;
    }
    Ok(invalid.is_empty())
}

/// One control's checkValidity (and, reporting, reportValidity).
fn validate_control(n: NodeId, report: bool) -> Result<bool, String> {
    if !with_quiet(|d| Ok::<bool, String>(candidate(d, n) && suffers(d, n)?))? {
        return Ok(true);
    }
    if !fire_invalid(&[n])?.is_empty() && report {
        super::call(n, "focus", &[])?;
    }
    Ok(false)
}

/// Submits `form` from `submitter` (None: the form itself, as requestSubmit() and implicit submission without a
/// button do): validated unless `novalidate` or the submitter's `formnovalidate`, then `submit`, a SubmitEvent.
pub fn submit_from(form: NodeId, submitter: Option<NodeId>) -> Result<(), String> {
    if !with_quiet(|d| d.connected(form)) || FIRING.with(|f| f.borrow().contains(&form)) {
        return Ok(());
    }
    let no_validate = with_quiet(|d| d.read_attr(form, "novalidate").is_some() || submitter.is_some_and(|s| d.read_attr(s, "formnovalidate").is_some()));
    FIRING.with(|f| f.borrow_mut().push(form));
    let result = (|| {
        if !no_validate && !validate_form(form, true)? {
            return Ok(());
        }
        let ev = with(|d| {
            let ev = d.new_event("submit", true, true, true);
            if let Ok(e) = d.event(ev) {
                e.submitter = Some(submitter);
            }
            ev
        });
        fire(Target::Node(form), ev).map(|_| ())
    })();
    FIRING.with(|f| f.borrow_mut().retain(|x| *x != form));
    result
}

/// The form members and the controls' constraint validation methods; None for another member.
pub fn call(n: NodeId, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    if !has_method(n, name) {
        return None;
    }
    let form = tag_of(n).as_deref() == Some("form");
    Some(match name {
        // No submission events; a page's form has nowhere to navigate.
        "submit" if form => Ok(Value::Undefined),
        "requestSubmit" if form => request_submit(n, args.first()).map(|()| Value::Undefined),
        "checkValidity" if form => validate_form(n, false).map(Value::Bool),
        "reportValidity" if form => validate_form(n, true).map(Value::Bool),
        "checkValidity" => validate_control(n, false).map(Value::Bool),
        "reportValidity" => validate_control(n, true).map(Value::Bool),
        "setCustomValidity" => match args.first() {
            Some(v) => {
                let message = objects::to_display(v);
                CUSTOM.with(|c| {
                    if message.is_empty() { c.borrow_mut().remove(&n) } else { c.borrow_mut().insert(n, message) };
                });
                Ok(Value::Undefined)
            }
            None => Err(format!("Failed to execute 'setCustomValidity' on '{}': 1 argument required, but only 0 present.", interface(n))),
        },
        _ => return None,
    })
}

fn interface(n: NodeId) -> &'static str {
    match tag_of(n).as_deref() {
        Some("select") => "HTMLSelectElement",
        Some("textarea") => "HTMLTextAreaElement",
        Some("button") => "HTMLButtonElement",
        Some("form") => "HTMLFormElement",
        _ => "HTMLInputElement",
    }
}

/// `form.requestSubmit(submitter)`: the submitter, when given, a submit button of this form.
fn request_submit(form: NodeId, submitter: Option<&Value>) -> Result<(), String> {
    const AT: &str = "Failed to execute 'requestSubmit' on 'HTMLFormElement':";
    let submitter = match submitter {
        None | Some(Value::Undefined | Value::Null) => None,
        Some(Value::Object(r)) => match objects::node_id(*r).filter(|s| with_quiet(|d| d.is_element(*s))) {
            Some(s) => Some(s),
            None => return Err(format!("{AT} parameter 1 is not of type 'HTMLElement'.")),
        },
        Some(_) => return Err(format!("{AT} parameter 1 is not of type 'HTMLElement'.")),
    };
    if let Some(s) = submitter {
        if !with_quiet(|d| text_field::is_submit_button(d, s)) {
            return Err(format!("{AT} The specified element is not a submit button."));
        }
        if with_quiet(|d| text_field::form_of(d, s)) != Some(form) {
            return Err(dom_exception("NotFoundError", format!("{AT} The specified element is not owned by this form element.")));
        }
    }
    submit_from(form, submitter)
}
