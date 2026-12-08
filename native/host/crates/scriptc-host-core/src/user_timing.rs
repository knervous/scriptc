//! `performance` beyond `now()`: `timeOrigin`, marks and measures (`mark`, `measure`, `clearMarks`, `clearMeasures`) and
//! the entries they leave (`getEntries`, `getEntriesByType`, `getEntriesByName`). An entry's `detail` is not kept.
use std::cell::RefCell;

use crate::objects::{self, Value};
use crate::{timers, values};

#[derive(Clone)]
struct Entry {
    name: String,
    kind: &'static str,
    start: f64,
    duration: f64,
}

thread_local! {
    static ENTRIES: RefCell<Vec<Entry>> = const { RefCell::new(Vec::new()) };
    static ORIGIN: f64 = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64() * 1000.0) - timers::now_ms();
}

pub const METHODS: &[&str] = &["now", "mark", "measure", "clearMarks", "clearMeasures", "getEntries", "getEntriesByType", "getEntriesByName"];

pub fn get(name: &str) -> Option<Value> {
    (name == "timeOrigin").then(|| Value::Number(ORIGIN.with(|o| *o)))
}

fn value(e: &Entry) -> Result<Value, String> {
    let v = values::new_object();
    let Value::Object(r) = v else { unreachable!() };
    values::set(r, "name", Value::Str(e.name.clone()))?;
    values::set(r, "entryType", Value::Str(e.kind.into()))?;
    values::set(r, "startTime", Value::Number(e.start))?;
    values::set(r, "duration", Value::Number(e.duration))?;
    values::set(r, "detail", Value::Null)?;
    Ok(v)
}

/// A time given as a number or as a mark's name (the last mark so named).
fn time(v: Option<&Value>, what: &str) -> Result<Option<f64>, String> {
    Ok(match v {
        None | Some(Value::Undefined | Value::Null) => None,
        Some(Value::Number(x)) => Some(*x),
        Some(v) => {
            let name = objects::to_display(v);
            let at = ENTRIES.with(|e| e.borrow().iter().rev().find(|e| e.kind == "mark" && e.name == name).map(|e| e.start));
            Some(at.ok_or_else(|| format!("SyntaxError: Failed to execute '{what}' on 'Performance': The mark '{name}' does not exist."))?)
        }
    })
}

pub fn call(name: &str, args: &[Value]) -> Result<Value, String> {
    let text = |i: usize| args.get(i).filter(|v| !matches!(v, Value::Undefined)).map(objects::to_display);
    let options = match args.get(1) {
        Some(Value::Object(r)) => Some(*r),
        _ => None,
    };
    let option = |key: &str| options.and_then(|r| objects::get(r, key).ok());
    let keep = |e: Entry| {
        let v = value(&e);
        ENTRIES.with(|all| all.borrow_mut().push(e));
        v
    };
    let list = |kept: &dyn Fn(&Entry) -> bool| {
        let mut found: Vec<Entry> = ENTRIES.with(|e| e.borrow().iter().filter(|e| kept(e)).cloned().collect());
        found.sort_by(|a, b| a.start.total_cmp(&b.start));
        Ok(values::new_array(&found.iter().map(value).collect::<Result<Vec<_>, String>>()?))
    };
    match name {
        "now" => Ok(Value::Number(timers::now_ms())),
        "mark" => {
            let name = text(0).ok_or("Failed to execute 'mark' on 'Performance': 1 argument required, but only 0 present.")?;
            let start = time(option("startTime").as_ref(), "mark")?.unwrap_or_else(timers::now_ms);
            keep(Entry { name, kind: "mark", start, duration: 0.0 })
        }
        "measure" => {
            let name = text(0).ok_or("Failed to execute 'measure' on 'Performance': 1 argument required, but only 0 present.")?;
            let (start, end, duration) = if options.is_some() {
                (time(option("start").as_ref(), "measure")?, time(option("end").as_ref(), "measure")?, time(option("duration").as_ref(), "measure")?)
            } else {
                (time(args.get(1), "measure")?, time(args.get(2), "measure")?, None)
            };
            let end = end.or_else(|| Some(start? + duration?)).unwrap_or_else(timers::now_ms);
            let start = start.unwrap_or_else(|| duration.map_or(0.0, |d| end - d));
            keep(Entry { name, kind: "measure", start, duration: end - start })
        }
        "clearMarks" | "clearMeasures" => {
            let (kind, only) = (if name == "clearMarks" { "mark" } else { "measure" }, text(0));
            ENTRIES.with(|e| e.borrow_mut().retain(|e| e.kind != kind || only.as_ref().is_some_and(|n| *n != e.name)));
            Ok(Value::Undefined)
        }
        "getEntries" => list(&|_| true),
        "getEntriesByType" => list(&|e| text(0).is_some_and(|t| t == e.kind)),
        "getEntriesByName" => list(&|e| text(0).is_some_and(|n| n == e.name) && text(1).is_none_or(|t| t == e.kind)),
        _ => Err(format!("{name} is not a function")),
    }
}
