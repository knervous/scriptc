//! Electron's `clipboard`, `powerMonitor` and `Notification` on the native host.
//!
//! - `clipboard`: text, on the clipboard the page's own copy and paste use (scriptc-host's clipboard.rs: the general
//!   pasteboard on macOS, or `SCRIPTC_HOST_PASTEBOARD`'s). HTML, RTF, images and bookmarks are notes. From Electron 44
//!   it is the W3C-shaped clipboard: `readText`, `writeText`, `has`, `read` and `write` answer promises (`read` and
//!   `write` carry the text only), and `clear` stays synchronous.
//! - `powerMonitor`: its events from the platform (macOS: the workspace's sleep, wake, session and power-off notices,
//!   and the screen's lock), `getSystemIdleTime()` and `getSystemIdleState(threshold)`. `isOnBatteryPower()` is false.
//! - `Notification`: the platform's notification center (macOS: UNUserNotificationCenter, which serves an app bundle
//!   only, so `Notification.isSupported()` is false for a bare executable). The first `show()` asks the user's
//!   permission. `click` and `close` events do not come back. In a test build, `<PREFIX>NOTIFY=echo` prints each
//!   notification instead of showing it.

use super::*;

thread_local! {
    /// Each Notification's options (held), by its number.
    static NOTICES: RefCell<HashMap<u32, Value>> = RefCell::new(HashMap::new());
    static NEXT_NOTICE: Cell<u32> = const { Cell::new(1) };
}

// ---- clipboard -----------------------------------------------------------------------------------------------------

/// A promise already settled with `v` (Electron 44's clipboard answers its reads and writes so).
fn settled(v: &Value) -> Value {
    let p = values::new_promise();
    if let Value::Object(r) = p {
        values::settle(r, false, v);
    }
    p
}

/// Whether the app's Electron is 44 or later, whose clipboard is asynchronous.
fn async_clipboard() -> bool {
    with_app(|a| a.electron.split('.').next().and_then(|m| m.parse::<u32>().ok())).is_some_and(|major| major >= 44)
}

/// The names `clipboard_call` answers: a read of one is that method (lib.rs `methods_of`).
pub(crate) const CLIPBOARD_METHODS: &[&str] = &[
    "availableFormats", "clear", "has", "read", "readBookmark", "readBuffer", "readFindText", "readHTML", "readImage",
    "readRTF", "readText", "write", "writeBookmark", "writeBuffer", "writeFindText", "writeHTML", "writeImage", "writeRTF",
    "writeText",
];

pub(crate) fn clipboard_call(name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    if async_clipboard() {
        return Some(Ok(match name {
            "readText" => settled(&str_value(dom::clipboard_text().unwrap_or_default())),
            "writeText" => {
                dom::set_clipboard_text(&text(args, 0));
                settled(&Value::Undefined)
            }
            "clear" => {
                dom::set_clipboard_text("");
                Value::Undefined
            }
            "has" => settled(&Value::Bool(text(args, 0) == "text/plain" && dom::clipboard_text().is_some_and(|t| !t.is_empty()))),
            "read" => {
                note("clipboard.read() (its items are served as text only, and here as none)");
                settled(&array(&[]))
            }
            "write" => {
                note("clipboard.write() (ClipboardItem)");
                settled(&Value::Undefined)
            }
            _ => return None,
        }));
    }
    Some(Ok(match name {
        "writeText" => {
            dom::set_clipboard_text(&text(args, 0));
            Value::Undefined
        }
        "readText" => str_value(dom::clipboard_text().unwrap_or_default()),
        "clear" => {
            dom::set_clipboard_text("");
            Value::Undefined
        }
        "availableFormats" => array(&if dom::clipboard_text().is_some_and(|t| !t.is_empty()) { vec![str_value("text/plain")] } else { Vec::new() }),
        "has" => Value::Bool(matches!(text(args, 0).as_str(), "text/plain" | "public.utf8-plain-text") && dom::clipboard_text().is_some_and(|t| !t.is_empty())),
        "write" => {
            let t = field(&arg(args, 0), "text");
            if !t.is_empty() {
                dom::set_clipboard_text(&t);
            }
            note("clipboard.write() beyond its text");
            Value::Undefined
        }
        "readHTML" | "readRTF" | "readBookmark" | "readFindText" | "readBuffer" => {
            note(&format!("clipboard.{name}()"));
            str_value("")
        }
        "writeHTML" | "writeRTF" | "writeImage" | "writeBookmark" | "writeFindText" | "writeBuffer" | "readImage" => {
            note(&format!("clipboard.{name}()"));
            Value::Undefined
        }
        _ => return None,
    }))
}

// ---- powerMonitor --------------------------------------------------------------------------------------------------

pub(crate) fn power_monitor() -> Value {
    let v = named("powerMonitor", || Kind::PowerMonitor);
    if !workers::in_worker() {
        platform::watch_power();
    }
    v
}

/// A platform notice for powerMonitor's listeners, on the next turn.
fn power_event(event: &'static str) {
    let Value::Object(r) = named("powerMonitor", || Kind::PowerMonitor) else { return };
    if event == "lock-screen" || event == "unlock-screen" {
        LOCKED.store(event == "lock-screen", Ordering::Relaxed);
    }
    objects::retain(r);
    queue(Task::Emit { obj: r, event: event.to_string(), args: Vec::new() });
}

static LOCKED: AtomicBool = AtomicBool::new(false);

/// The names `power_call` answers (with EventEmitter's).
pub(crate) const POWER_METHODS: &[&str] = &["getCurrentThermalState", "getSystemIdleState", "getSystemIdleTime", "isOnBatteryPower"];

pub(crate) fn power_call(o: &Obj, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(Ok(match name {
        "getSystemIdleTime" => Value::Number(platform::idle_seconds().floor()),
        "getSystemIdleState" => {
            let threshold = number_or(&arg(args, 0), 60.0);
            str_value(if LOCKED.load(Ordering::Relaxed) {
                "locked"
            } else if platform::idle_seconds() >= threshold {
                "idle"
            } else {
                "active"
            })
        }
        "isOnBatteryPower" => Value::Bool(false),
        "getCurrentThermalState" => str_value("nominal"),
        _ => return emitter_call(o, name, args),
    }))
}

pub(crate) fn power_get(name: &str) -> Value {
    match name {
        "onBatteryPower" => Value::Bool(false),
        _ => Value::Undefined,
    }
}

// ---- Notification --------------------------------------------------------------------------------------------------

pub(crate) fn notification_ctor() -> Value {
    named("Notification", || Kind::NotificationCtor)
}

pub(crate) fn notification_ctor_get(name: &str) -> Value {
    match name {
        "isSupported" => func(|_, _| Ok(Value::Bool(!workers::in_worker() && (echo_notices() || platform::notices_supported())))),
        _ => Value::Undefined,
    }
}

pub(crate) fn new_notification(args: &[Value]) -> Result<Value, String> {
    let options = match arg(args, 0) {
        v @ Value::Object(_) => v,
        _ => plain(&[]),
    };
    values::retain_value(&options);
    let n = NEXT_NOTICE.with(|c| {
        let n = c.get();
        c.set(n + 1);
        n
    });
    NOTICES.with(|m| m.borrow_mut().insert(n, options));
    Ok(make(Kind::Notification(n), false))
}

/// `<PREFIX>NOTIFY=echo` in a test build.
fn echo_notices() -> bool {
    test_hooks() && scriptc_host::core::config::var("NOTIFY").is_ok_and(|v| v == "echo")
}

pub(crate) fn notification_get(n: u32, name: &str) -> Value {
    let options = NOTICES.with(|m| m.borrow().get(&n).cloned()).unwrap_or(Value::Undefined);
    match name {
        "title" | "subtitle" | "body" => str_value(field(&options, name)),
        "silent" => Value::Bool(flag(&options, "silent")),
        _ => Value::Undefined,
    }
}

/// The names `notification_call` answers (with EventEmitter's).
pub(crate) const NOTIFICATION_METHODS: &[&str] = &["close", "show"];

pub(crate) fn notification_call(o: &Obj, n: u32, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let options = NOTICES.with(|m| m.borrow().get(&n).cloned()).unwrap_or(Value::Undefined);
    Some(Ok(match name {
        "show" => {
            let (title, subtitle, body, silent) = (field(&options, "title"), field(&options, "subtitle"), field(&options, "body"), flag(&options, "silent"));
            if echo_notices() {
                eprintln!("scriptw-electron: notification {title:?} {body:?}");
                emit(o, "show", &[plain(&[])]);
            } else if platform::notices_supported() {
                platform::notify(&format!("scriptw-{}-{n}", std::process::id()), &title, &subtitle, &body, silent);
                emit(o, "show", &[plain(&[])]);
            } else {
                note("Notification.show() outside an app bundle");
                emit(o, "failed", &[plain(&[]), str_value("notifications need an app bundle")]);
            }
            Value::Undefined
        }
        "close" => {
            platform::withdraw(&format!("scriptw-{}-{n}", std::process::id()));
            Value::Undefined
        }
        _ => return emitter_call(o, name, args),
    }))
}

#[cfg(target_os = "macos")]
mod platform {
    use std::ffi::{CStr, c_char};

    use objc2::rc::autoreleasepool;
    use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel};
    use objc2::{class, msg_send, sel};

    type Id = *mut AnyObject;

    #[link(name = "AppKit", kind = "framework")]
    unsafe extern "C" {}
    #[link(name = "UserNotifications", kind = "framework")]
    unsafe extern "C" {}
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state: i32, event: u32) -> f64;
    }

    unsafe fn ns(s: &str) -> Id {
        let c = std::ffi::CString::new(s.replace('\0', "")).unwrap_or_default();
        unsafe { msg_send![class!(NSString), stringWithUTF8String: c.as_ptr()] }
    }

    unsafe fn rust(s: Id) -> String {
        if s.is_null() {
            return String::new();
        }
        let p: *const c_char = unsafe { msg_send![s, UTF8String] };
        if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() }
    }

    /// Seconds since the user's last input (the combined session's, any event).
    pub fn idle_seconds() -> f64 {
        unsafe { CGEventSourceSecondsSinceLastEventType(0, u32::MAX) }
    }

    extern "C-unwind" fn notice(_this: &AnyObject, _cmd: Sel, note: Id) {
        let name = unsafe { rust(msg_send![note, name]) };
        let event = match name.as_str() {
            "NSWorkspaceWillSleepNotification" => "suspend",
            "NSWorkspaceDidWakeNotification" => "resume",
            "NSWorkspaceWillPowerOffNotification" => "shutdown",
            "NSWorkspaceSessionDidBecomeActiveNotification" => "user-did-become-active",
            "NSWorkspaceSessionDidResignActiveNotification" => "user-did-resign-active",
            "com.apple.screenIsLocked" => "lock-screen",
            "com.apple.screenIsUnlocked" => "unlock-screen",
            _ => return,
        };
        super::power_event(event);
        scriptc_host::core::window::wake();
    }

    /// The workspace's and the screen's notices, watched from the first powerMonitor on (main thread).
    pub fn watch_power() {
        static WATCHING: std::sync::OnceLock<()> = std::sync::OnceLock::new();
        WATCHING.get_or_init(|| {
            autoreleasepool(|_| unsafe {
                let mut class = ClassBuilder::new(c"ScriptwPowerObserver", class!(NSObject)).expect("the power observer's class");
                class.add_method(sel!(notice:), notice as extern "C-unwind" fn(_, _, _));
                let observer: Id = msg_send![class.register(), new];
                let workspace: Id = msg_send![class!(NSWorkspace), sharedWorkspace];
                let center: Id = msg_send![workspace, notificationCenter];
                for name in ["NSWorkspaceWillSleepNotification", "NSWorkspaceDidWakeNotification", "NSWorkspaceWillPowerOffNotification", "NSWorkspaceSessionDidBecomeActiveNotification", "NSWorkspaceSessionDidResignActiveNotification"] {
                    let _: () = msg_send![center, addObserver: observer, selector: sel!(notice:), name: ns(name), object: std::ptr::null_mut::<AnyObject>()];
                }
                let distributed: Id = msg_send![class!(NSDistributedNotificationCenter), defaultCenter];
                for name in ["com.apple.screenIsLocked", "com.apple.screenIsUnlocked"] {
                    let _: () = msg_send![distributed, addObserver: observer, selector: sel!(notice:), name: ns(name), object: std::ptr::null_mut::<AnyObject>()];
                }
            });
        });
    }

    /// The notification center serves a process that is an app bundle (with an identifier).
    pub fn notices_supported() -> bool {
        autoreleasepool(|_| unsafe {
            let bundle: Id = msg_send![class!(NSBundle), mainBundle];
            let id: Id = msg_send![bundle, bundleIdentifier];
            let path = rust(msg_send![bundle, bundlePath]);
            !id.is_null() && path.ends_with(".app") && AnyClass::get(c"UNUserNotificationCenter").is_some()
        })
    }

    fn center() -> Option<Id> {
        if !notices_supported() {
            return None;
        }
        let class = AnyClass::get(c"UNUserNotificationCenter")?;
        let center: Id = unsafe { msg_send![class, currentNotificationCenter] };
        (!center.is_null()).then_some(center)
    }

    pub fn notify(id: &str, title: &str, subtitle: &str, body: &str, silent: bool) {
        let Some(center) = center() else { return };
        autoreleasepool(|_| unsafe {
            static ASKED: std::sync::OnceLock<()> = std::sync::OnceLock::new();
            ASKED.get_or_init(|| {
                // Alert | sound | badge.
                let answered = block2::RcBlock::new(|_granted: Bool, _error: Id| {});
                let _: () = msg_send![center, requestAuthorizationWithOptions: 7usize, completionHandler: &*answered];
            });
            let (Some(content), Some(request)) = (AnyClass::get(c"UNMutableNotificationContent"), AnyClass::get(c"UNNotificationRequest")) else { return };
            let content: Id = msg_send![content, new];
            let _: () = msg_send![content, setTitle: ns(title)];
            if !subtitle.is_empty() {
                let _: () = msg_send![content, setSubtitle: ns(subtitle)];
            }
            let _: () = msg_send![content, setBody: ns(body)];
            if !silent && let Some(sound) = AnyClass::get(c"UNNotificationSound") {
                let sound: Id = msg_send![sound, defaultSound];
                let _: () = msg_send![content, setSound: sound];
            }
            let request: Id = msg_send![request, requestWithIdentifier: ns(id), content: content, trigger: std::ptr::null_mut::<AnyObject>()];
            let _: () = msg_send![center, addNotificationRequest: request, withCompletionHandler: std::ptr::null_mut::<AnyObject>()];
            let _: () = msg_send![content, release];
        });
    }

    pub fn withdraw(id: &str) {
        let Some(center) = center() else { return };
        autoreleasepool(|_| unsafe {
            let ids: Id = msg_send![class!(NSArray), arrayWithObject: ns(id)];
            let _: () = msg_send![center, removeDeliveredNotificationsWithIdentifiers: ids];
            let _: () = msg_send![center, removePendingNotificationRequestsWithIdentifiers: ids];
        });
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    pub fn idle_seconds() -> f64 {
        0.0
    }
    pub fn watch_power() {}
    pub fn notices_supported() -> bool {
        false
    }
    pub fn notify(_id: &str, _title: &str, _subtitle: &str, _body: &str, _silent: bool) {}
    pub fn withdraw(_id: &str) {}
}
