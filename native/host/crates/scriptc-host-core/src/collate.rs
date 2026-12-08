//! `Intl.Collator` and `localeCompare`'s collation, from the operating system's own ICU: the library and data Chrome
//! builds in, so the order is the same one (the versions of CLDR's data may differ).
//!
//! - macOS and iOS: `/usr/lib/libicucore.dylib`;
//! - Windows 10 (1903) and later: `icu.dll` in System32;
//! - Android 12 (API 31) and later: `libicu.so`;
//! - elsewhere, and on older systems: none. `new Intl.Collator()` then throws and says so; it never answers another
//!   order in silence.
//!
//! The library is opened on first use, so a program that never collates loads nothing.

use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::OnceLock;

use crate::objects::{self, Value};
use crate::{abi, values};

/// The functions used, all in ICU's stable C API (`ucol.h`, `uloc.h`), which the three systems export unversioned.
struct Icu {
    open: unsafe extern "C" fn(*const c_char, *mut c_int) -> *mut c_void,
    close: unsafe extern "C" fn(*mut c_void),
    set: unsafe extern "C" fn(*mut c_void, c_int, c_int, *mut c_int),
    get: unsafe extern "C" fn(*const c_void, c_int, *mut c_int) -> c_int,
    compare: unsafe extern "C" fn(*const c_void, *const c_char, i32, *const c_char, i32, *mut c_int) -> c_int,
    locale: unsafe extern "C" fn(*const c_void, c_int, *mut c_int) -> *const c_char,
    from_tag: unsafe extern "C" fn(*const c_char, *mut c_char, i32, *mut i32, *mut c_int) -> i32,
    to_tag: unsafe extern "C" fn(*const c_char, *mut c_char, i32, i8, *mut c_int) -> i32,
}

// UColAttribute and UColAttributeValue (ucol.h).
const ALTERNATE_HANDLING: c_int = 1;
const CASE_FIRST: c_int = 2;
const CASE_LEVEL: c_int = 3;
const NORMALIZATION_MODE: c_int = 4;
const STRENGTH: c_int = 5;
const NUMERIC: c_int = 7;
const PRIMARY: c_int = 0;
const SECONDARY: c_int = 1;
const TERTIARY: c_int = 2;
const OFF: c_int = 16;
const ON: c_int = 17;
const SHIFTED: c_int = 20;
const NON_IGNORABLE: c_int = 21;
const LOWER_FIRST: c_int = 24;
const UPPER_FIRST: c_int = 25;

#[cfg(unix)]
fn symbols() -> Option<impl Fn(&CStr) -> *mut c_void> {
    unsafe extern "C" {
        fn dlopen(path: *const c_char, mode: c_int) -> *mut c_void;
        fn dlsym(library: *mut c_void, name: *const c_char) -> *mut c_void;
    }
    const RTLD_NOW: c_int = 2;
    let path: &CStr = if cfg!(target_vendor = "apple") {
        c"/usr/lib/libicucore.dylib"
    } else if cfg!(target_os = "android") {
        c"libicu.so"
    } else {
        return None;
    };
    let library = unsafe { dlopen(path.as_ptr(), RTLD_NOW) };
    (!library.is_null()).then(|| move |name: &CStr| unsafe { dlsym(library, name.as_ptr()) })
}

#[cfg(windows)]
fn symbols() -> Option<impl Fn(&CStr) -> *mut c_void> {
    use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExA};
    let library = unsafe { LoadLibraryExA(c"icu.dll".as_ptr().cast(), std::ptr::null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32) };
    (!library.is_null())
        .then(|| move |name: &CStr| unsafe { GetProcAddress(library, name.as_ptr().cast()) }.map_or(std::ptr::null_mut(), |f| f as *mut c_void))
}

fn icu() -> Option<&'static Icu> {
    static ICU: OnceLock<Option<Icu>> = OnceLock::new();
    ICU.get_or_init(|| {
        let symbol = symbols()?;
        // Each symbol is the C function of that name, whose type the field has.
        macro_rules! function {
            ($name:literal) => {{
                let f = symbol($name);
                if f.is_null() {
                    return None;
                }
                unsafe { std::mem::transmute(f) }
            }};
        }
        Some(Icu {
            open: function!(c"ucol_open"),
            close: function!(c"ucol_close"),
            set: function!(c"ucol_setAttribute"),
            get: function!(c"ucol_getAttribute"),
            compare: function!(c"ucol_strcollUTF8"),
            locale: function!(c"ucol_getLocaleByType"),
            from_tag: function!(c"uloc_forLanguageTag"),
            to_tag: function!(c"uloc_toLanguageTag"),
        })
    })
    .as_ref()
}

thread_local! {
    /// The collators opened last, newest first, by request and options: `a.localeCompare(b, locales, options)` in a
    /// sort asks for the same one at each comparison.
    static RECENT: RefCell<Vec<(Request, Rc<Collator>)>> = const { RefCell::new(Vec::new()) };
}
const RECENT_MAX: usize = 4;

/// What a collator is opened from.
#[derive(Clone, PartialEq, Eq)]
struct Request {
    tag: String,
    search: bool,
    numeric: Option<bool>,
    case_first: Option<&'static str>,
    sensitivity: Option<&'static str>,
    ignore_punctuation: Option<bool>,
}

/// One constructed collator: ICU's, with the options ECMA-402 resolved.
pub struct Collator {
    icu: &'static Icu,
    handle: *mut c_void,
    locale: String,
    search: bool,
    sensitivity: &'static str,
    collation: String,
}

impl Drop for Collator {
    fn drop(&mut self) {
        unsafe { (self.icu.close)(self.handle) }
    }
}

fn range_error(message: &str) -> String {
    abi::throw(values::new_error("RangeError", message))
}

/// An option that takes one of `allowed`, as ECMA-402's GetOption reads it.
fn choice(options: Option<&Value>, name: &str, allowed: &[&'static str]) -> Result<Option<&'static str>, String> {
    let Some(value) = crate::intl::option(options, name) else { return Ok(None) };
    let text = objects::to_display(&value);
    match allowed.iter().find(|a| **a == text) {
        Some(found) => Ok(Some(*found)),
        None => Err(range_error(&format!("Value {text} out of range for Intl.Collator options property {name}"))),
    }
}

fn flag(options: Option<&Value>, name: &str) -> Option<bool> {
    crate::intl::option(options, name).map(|v| values::truthy(&v))
}

/// The first requested locale's tag, or the page's own language.
fn requested(locales: Option<&Value>) -> Result<String, String> {
    let first = match locales {
        None | Some(Value::Undefined) => None,
        Some(Value::Str(tag)) => Some(tag.clone()),
        Some(Value::Object(r)) => match objects::get(*r, "0")? {
            Value::Str(tag) => Some(tag),
            Value::Undefined => None,
            _ => return Err("Language ID should be string or object.".into()),
        },
        Some(_) => return Err("Incorrect locale information provided".into()),
    };
    Ok(first.unwrap_or_else(|| "en-US".into()))
}

/// `new Intl.Collator(locales, options)`.
pub fn collator(locales: Option<&Value>, options: Option<&Value>) -> Result<Rc<Collator>, String> {
    let Some(icu) = icu() else {
        return Err("Intl.Collator is not available: this system has no ICU library".into());
    };
    let request = Request {
        tag: requested(locales)?,
        search: choice(options, "usage", &["sort", "search"])? == Some("search"),
        numeric: flag(options, "numeric"),
        case_first: choice(options, "caseFirst", &["upper", "lower", "false"])?,
        sensitivity: choice(options, "sensitivity", &["base", "accent", "case", "variant"])?,
        ignore_punctuation: flag(options, "ignorePunctuation"),
    };
    if let Some(found) = RECENT.with_borrow(|r| r.iter().find(|(q, _)| *q == request).map(|(_, c)| c.clone())) {
        return Ok(found);
    }
    let opened = Rc::new(Collator::open(icu, &request)?);
    RECENT.with_borrow_mut(|r| {
        r.truncate(RECENT_MAX - 1);
        r.insert(0, (request, opened.clone()));
    });
    Ok(opened)
}

/// A key of a language tag's Unicode extension: "phonebk" for `co` in de-u-co-phonebk, "true" for a key alone.
fn tag_key(tag: &str, key: &str) -> Option<String> {
    let tag = tag.to_ascii_lowercase();
    let mut subtags = tag.split('-').skip_while(|s| *s != "u").skip(1).take_while(|s| s.len() > 1).skip_while(|s| *s != key);
    subtags.next()?;
    let value: Vec<&str> = subtags.take_while(|s| s.len() > 2).collect();
    Some(if value.is_empty() { "true".into() } else { value.join("-") })
}

impl Collator {
    /// The options applied as V8 applies them to its own ICU.
    fn open(icu: &'static Icu, request: &Request) -> Result<Collator, String> {
        let Request { tag, search, .. } = request;
        let wrong = || range_error(&format!("Incorrect locale information provided: {tag}"));
        let text = CString::new(tag.as_str()).map_err(|_| wrong())?;
        let mut id = [0 as c_char; 256];
        let (mut parsed, mut status) = (0i32, 0);
        unsafe { (icu.from_tag)(text.as_ptr(), id.as_mut_ptr(), id.len() as i32 - 1, &mut parsed, &mut status) };
        if status > 0 || tag.is_empty() || parsed as usize != tag.len() {
            return Err(wrong());
        }
        let mut id = unsafe { CStr::from_ptr(id.as_ptr()) }.to_string_lossy().into_owned();
        if *search {
            id.push_str(if id.contains('@') { ";collation=search" } else { "@collation=search" });
        }
        let id = CString::new(id).map_err(|_| wrong())?;
        status = 0;
        let handle = unsafe { (icu.open)(id.as_ptr(), &mut status) };
        if status > 0 || handle.is_null() {
            return Err(range_error("Internal error. Icu error."));
        }
        let mut collator = Collator { icu, handle, locale: String::new(), search: *search, sensitivity: "variant", collation: "default".into() };
        if let Some(on) = request.numeric {
            collator.set(NUMERIC, if on { ON } else { OFF });
        }
        match request.case_first {
            Some("upper") => collator.set(CASE_FIRST, UPPER_FIRST),
            Some("lower") => collator.set(CASE_FIRST, LOWER_FIRST),
            Some(_) => collator.set(CASE_FIRST, OFF),
            None => {}
        }
        collator.set(NORMALIZATION_MODE, ON);
        match request.sensitivity {
            Some("base") => collator.set(STRENGTH, PRIMARY),
            Some("accent") => collator.set(STRENGTH, SECONDARY),
            Some("case") => {
                collator.set(CASE_LEVEL, ON);
                collator.set(STRENGTH, PRIMARY);
            }
            None if *search => {}
            _ => collator.set(STRENGTH, TERTIARY),
        }
        if let Some(on) = request.ignore_punctuation {
            collator.set(ALTERNATE_HANDLING, if on { SHIFTED } else { NON_IGNORABLE });
        }
        collator.sensitivity = match (collator.get(STRENGTH), collator.get(CASE_LEVEL)) {
            (PRIMARY, ON) => "case",
            (PRIMARY, _) => "base",
            (SECONDARY, _) => "accent",
            _ => "variant",
        };
        // The tag's own collation keys stay in the resolved locale unless an option overrode them.
        let mut keys = String::new();
        for key in ["co", "kf", "kn"] {
            let Some(value) = tag_key(tag, key) else { continue };
            let used = match key {
                "co" if !*search => {
                    collator.collation = value.clone();
                    true
                }
                "kf" => request.case_first.is_none_or(|v| v == value),
                "kn" => request.numeric.is_none_or(|v| v == (value != "false")),
                _ => false,
            };
            if used {
                keys.push_str(&format!("-{key}"));
                if value != "true" {
                    keys.push_str(&format!("-{value}"));
                }
            }
        }
        collator.locale = collator.resolved_locale();
        if !keys.is_empty() {
            collator.locale.push_str(&format!("-u{keys}"));
        }
        Ok(collator)
    }

    fn set(&self, attribute: c_int, value: c_int) {
        let mut status = 0;
        unsafe { (self.icu.set)(self.handle, attribute, value, &mut status) }
    }

    fn get(&self, attribute: c_int) -> c_int {
        let mut status = 0;
        unsafe { (self.icu.get)(self.handle, attribute, &mut status) }
    }

    /// The locale ICU found for the request, without its keywords, as a language tag.
    fn resolved_locale(&self) -> String {
        const VALID: c_int = 1;
        let mut status = 0;
        let found = unsafe { (self.icu.locale)(self.handle, VALID, &mut status) };
        if status > 0 || found.is_null() {
            return "en-US".into();
        }
        let found = unsafe { CStr::from_ptr(found) }.to_string_lossy();
        let base = CString::new(found.split('@').next().unwrap_or("")).unwrap_or_default();
        let mut tag = [0 as c_char; 256];
        status = 0;
        unsafe { (self.icu.to_tag)(base.as_ptr(), tag.as_mut_ptr(), tag.len() as i32 - 1, 0, &mut status) };
        match unsafe { CStr::from_ptr(tag.as_ptr()) }.to_string_lossy() {
            t if status > 0 || t.is_empty() || t == "und" => "en-US".into(),
            t => t.into_owned(),
        }
    }

    /// -1, 0 or 1.
    pub fn compare(&self, a: &str, b: &str) -> Result<f64, String> {
        let (Ok(a_len), Ok(b_len)) = (i32::try_from(a.len()), i32::try_from(b.len())) else {
            return Err(range_error("Invalid string length"));
        };
        let mut status = 0;
        let order = unsafe { (self.icu.compare)(self.handle, a.as_ptr().cast(), a_len, b.as_ptr().cast(), b_len, &mut status) };
        if status > 0 { Err(range_error("Internal error. Icu error.")) } else { Ok(f64::from(order)) }
    }

    pub fn resolved_options(&self) -> Result<Value, String> {
        let options = values::new_object();
        if let Value::Object(r) = &options {
            let text = |s: &str| Value::Str(s.into());
            let case_first = match self.get(CASE_FIRST) {
                UPPER_FIRST => "upper",
                LOWER_FIRST => "lower",
                _ => "false",
            };
            values::set(*r, "locale", text(&self.locale))?;
            values::set(*r, "usage", text(if self.search { "search" } else { "sort" }))?;
            values::set(*r, "sensitivity", text(self.sensitivity))?;
            values::set(*r, "ignorePunctuation", Value::Bool(self.get(ALTERNATE_HANDLING) == SHIFTED))?;
            values::set(*r, "collation", text(&self.collation))?;
            values::set(*r, "numeric", Value::Bool(self.get(NUMERIC) == ON))?;
            values::set(*r, "caseFirst", text(case_first))?;
        }
        Ok(options)
    }
}
