//! The native host for an Electron app compiled whole (scriptw `project-gen --electron --native`): scriptc-host with a
//! layer serving the `electron` module, the Node builtins an Electron main process reads (`node:path`, `node:url`,
//! `node:worker_threads`, `process`), and the app's other layers as threads of the one executable. No browser engine:
//! a window's page is the host's Blitz document.
//!
//! The app is one native page program. Its main process's modules run at start. A window's preload and page scripts
//! are modules of the same program, which the generated registry (`scriptw:electron-native`) loads with a deferred
//! `import()` when `loadFile` names their page. A utility process and a worker thread are worker pieces, each on a
//! thread and runtime instance of its own. IPC is in-process: `ipcRenderer.invoke` queues a task that the main side's
//! handler answers on a later loop turn. docs/electron-native.md has the whole mapping and what an app gives up.
//!
//! - One page per process: the host has one document, so a second window that loads a page is refused.
//! - `webContents.executeJavaScript` runs no JavaScript source: it calls a page function (`window.f(<JSON args>)`) or
//!   reads a property path (`document.title`), and rejects anything else.
//! - The page and the main process share one global scope (no context isolation): `contextBridge` sets the window's
//!   property.
//! - `protocol.handle`'s handlers answer the page's `fetch()` of their scheme (the host hands its Request to the layer,
//!   layer.rs `scheme_fetch`); a window cannot load a page from one.
//! - `dialog` shows the platform's own panels, app-modal (not a sheet on the window); in a test build (project-gen's
//!   `testHooks`) `<PREFIX>DIALOG_PATHS` and `<PREFIX>DIALOG_BUTTON` answer them ahead (dialogs.rs). `shell` hands
//!   URLs and paths to the platform's opener; in a test build `<PREFIX>SHELL=echo` prints them instead.

mod desktop;
mod dialogs;
mod menu;
mod sqlite;
mod single;

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, VecDeque};
use std::ffi::c_void;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};

use scriptc_host::core::abi::{self, HostVal};
use scriptc_host::core::{dom, modules, objects, values, workers};
use scriptc_host::{Config, Failure, Layer, Value};

const CONFIG: Config = Config {
    app_name: "scriptw-electron",
    env_prefix: "SCRIPTW_ELECTRON_HOST_",
    product: "scriptw-electron",
    version: env!("CARGO_PKG_VERSION"),
    window_title: "scriptw electron",
    window_class: "ScriptwElectronWindow",
    api_origin: None,
    window_colours: None,
    installed_page: "index.html",
    installed_root: ".",
};

// ---- the layer's objects ------------------------------------------------------------------------------------------

type Native = Rc<dyn Fn(Option<u64>, &[Value]) -> Result<Value, String>>;

#[derive(Clone)]
enum Kind {
    /// A function (`join`, `fileURLToPath`, the registry's functions).
    Func(Native),
    /// A module's namespace (a default or namespace import).
    Namespace(&'static str),
    App,
    IpcMain,
    IpcRenderer,
    ContextBridge,
    UtilityProcess,
    Protocol,
    Shell,
    Dialog,
    CommandLine,
    /// `BrowserWindow`: the constructor and its statics.
    WindowCtor,
    /// node:worker_threads' `Worker`.
    NodeWorkerCtor,
    /// `Menu` (its statics and constructor), a Menu, and `MenuItem` (menu.rs).
    MenuCtor,
    Menu(u32),
    MenuItemCtor,
    /// `clipboard`, `powerMonitor`, `Notification` and a Notification (desktop.rs).
    Clipboard,
    PowerMonitor,
    NotificationCtor,
    Notification(u32),
    /// node:sqlite's `DatabaseSync` and `StatementSync`, and their objects (sqlite.rs).
    SqliteDatabaseCtor,
    SqliteDatabase(u32),
    SqliteStatementCtor,
    SqliteStatement(u32),
    Window(u32),
    WebContents(u32),
    /// A utility process or a worker thread, on the main side.
    Child(u32),
    /// A child's port to its parent: Electron's `process.parentPort` (its listeners get `{ data }`) or
    /// node:worker_threads' `parentPort` (the data itself), told apart by their names (`toPort`).
    Port,
    Process,
    /// `process.stdout` (1) or `process.stderr` (2).
    Stream(i32),
}

struct Obj {
    kind: Kind,
    /// The host object that stands for it.
    r: u64,
    /// Its event listeners: event, function, once.
    listeners: RefCell<Vec<(String, Value, bool)>>,
    /// Properties the program set that the object does not have itself (`app.isQuitting = true`), held.
    props: RefCell<Vec<(String, Value)>>,
}

thread_local! {
    static OBJS: RefCell<HashMap<u64, Rc<Obj>>> = RefCell::new(HashMap::new());
    static NEXT: Cell<u64> = const { Cell::new(1) };
    /// This thread's objects that have one identity (`app`, `ipcMain`, `process`).
    static NAMED: RefCell<HashMap<String, u64>> = RefCell::new(HashMap::new());
    static NOTED: RefCell<Vec<String>> = const { RefCell::new(Vec::new()) };
}

/// A new object of the layer's. `keep`: held for the process's life (its identity stable); otherwise it lives while the
/// program holds it.
fn make(kind: Kind, keep: bool) -> Value {
    let id = NEXT.with(|n| {
        let id = n.get();
        n.set(id + 1);
        id
    });
    let v = objects::new_layer_object(id);
    let Value::Object(r) = v else { return Value::Undefined };
    if keep {
        objects::retain(r);
    }
    OBJS.with(|o| o.borrow_mut().insert(id, Rc::new(Obj { kind, r, listeners: RefCell::new(Vec::new()), props: RefCell::new(Vec::new()) })));
    v
}

fn func(f: impl Fn(Option<u64>, &[Value]) -> Result<Value, String> + 'static) -> Value {
    make(Kind::Func(Rc::new(f)), false)
}

/// The names each object's calls answer (`<x>_call` answers `<X>_METHODS`; EventEmitter's, emitter_call, for the
/// objects that are emitters): a read of one is that method as a function, as in Electron (`typeof win.isDestroyed`,
/// `typeof contextBridge.exposeInMainWorld` are "function"; untyped code reads a method before it calls it).
/// tests/electron-gen/host-methods.mjs checks every dispatcher `object_call_method` names against its list, and that
/// `methods_of` reads each list, so a dispatcher without one fails the gate.
const EMITTER_METHODS: &[&str] = &[
    "addListener", "emit", "eventNames", "getMaxListeners", "listenerCount", "listeners", "off", "on", "once",
    "prependListener", "prependOnceListener", "rawListeners", "removeAllListeners", "removeListener", "setMaxListeners",
];
const WINDOW_METHODS: &[&str] = &[
    "blur", "center", "close", "destroy", "focus", "getBounds", "getContentBounds", "getContentSize", "getSize", "getTitle",
    "hide", "isDestroyed", "isFocused", "isFullScreen", "isMaximized", "isMinimized", "isVisible", "loadFile", "loadURL",
    "maximize", "minimize", "reload", "reloadIgnoringCache", "removeMenu", "restore", "setAlwaysOnTop",
    "setAutoHideMenuBar", "setBounds", "setFullScreen", "setIcon", "setMenu", "setMenuBarVisibility", "setPosition",
    "setProgressBar", "setResizable", "setSize", "setTitle", "show", "showInactive", "unmaximize",
];
const CONTENTS_METHODS: &[&str] = &[
    "capturePage", "closeDevTools", "executeJavaScript", "executeJavaScriptInIsolatedWorld", "getTitle", "getURL",
    "getUserAgent", "getZoomFactor", "getZoomLevel", "insertCSS", "isDestroyed", "isDevToolsOpened", "isLoading",
    "openDevTools", "print", "reload", "reloadIgnoringCache", "send", "setAudioMuted", "setUserAgent",
    "setWindowOpenHandler", "setZoomFactor", "setZoomLevel", "toggleDevTools",
];
const PROCESS_METHODS: &[&str] = &["cwd", "exit", "getSystemVersion", "hrtime", "memoryUsage", "nextTick", "uptime"];
const IPC_MAIN_METHODS: &[&str] = &["handle", "handleOnce", "removeHandler"];
const IPC_RENDERER_METHODS: &[&str] = &["invoke", "postMessage", "send", "sendSync", "sendToHost"];
const CHILD_METHODS: &[&str] = &["kill", "postMessage", "ref", "terminate", "unref"];
const PORT_METHODS: &[&str] = &["close", "postMessage", "ref", "start", "unref"];
const PROTOCOL_METHODS: &[&str] = &["handle", "isProtocolHandled", "isProtocolIntercepted", "isProtocolRegistered", "registerSchemesAsPrivileged", "unhandle"];
const SHELL_METHODS: &[&str] = &["beep", "openExternal", "openPath", "readShortcutLink", "showItemInFolder", "trashItem", "writeShortcutLink"];
const DIALOG_METHODS: &[&str] = &[
    "showCertificateTrustDialog", "showErrorBox", "showMessageBox", "showMessageBoxSync", "showOpenDialog", "showOpenDialogSync",
    "showSaveDialog", "showSaveDialogSync",
];
const CONTEXT_BRIDGE_METHODS: &[&str] = &["exposeInIsolatedWorld", "exposeInMainWorld"];
const UTILITY_PROCESS_METHODS: &[&str] = &["fork"];
const COMMAND_LINE_METHODS: &[&str] = &["appendArgument", "appendSwitch", "getSwitchValue", "hasSwitch", "removeSwitch"];
const STREAM_METHODS: &[&str] = &["end", "write"];
const APP_METHODS: &[&str] = &[
    "addRecentDocument", "clearRecentDocuments", "disableHardwareAcceleration", "exit", "focus", "getAppPath", "getLocale",
    "getName", "getPath", "getSystemLocale", "getVersion", "hasSingleInstanceLock", "hide", "isDefaultProtocolClient",
    "isReady", "quit", "relaunch", "releaseSingleInstanceLock", "removeAsDefaultProtocolClient",
    "requestSingleInstanceLock", "setAboutPanelOptions", "setAppUserModelId", "setAsDefaultProtocolClient", "setBadgeCount",
    "setLoginItemSettings", "setName", "setPath", "show", "whenReady",
];

/// Object `id`'s method `name` as a function: a call of it is the object's method call, whatever `this` it gets.
fn method_value(id: u64, name: &str) -> Value {
    let name = name.to_string();
    func(move |_, args| ElectronHost.object_call_method(id, &name, args).unwrap_or_else(|| Err(format!("{name} is not a function"))))
}

/// A read of a name `methods` lists (or EventEmitter's, on an emitter), on object `id`: the method; anything else is
/// undefined.
fn method_read(id: u64, name: &str, methods: &[&str], emitter: bool) -> Value {
    if methods.contains(&name) || (emitter && EMITTER_METHODS.contains(&name)) { method_value(id, name) } else { Value::Undefined }
}

/// `process.resourcesPath`: the folder of the app's resources (its packager's extra resources). In a macOS bundle that
/// is Contents/Resources, which holds the app's folder (Resources/app) beside them, as a packaged Electron app's does;
/// beside a bare executable, the executable's folder, where project-gen copies them.
fn resources_path() -> String {
    let r = root();
    match r.strip_suffix("/Contents/Resources/app") {
        Some(bundle) if bundle.ends_with(".app") => format!("{bundle}/Contents/Resources"),
        _ => r,
    }
}

/// `contextBridge`'s calls: what the preload exposes is set on the window (the page and the preload share one world).
fn context_bridge_call(name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "exposeInMainWorld" | "exposeInIsolatedWorld" => {
            let (key, api) = if name == "exposeInMainWorld" { (text(args, 0), arg(args, 1)) } else { (text(args, 1), arg(args, 2)) };
            match objects::global("window") {
                Ok(Value::Object(w)) => objects::set(w, &key, api).map(|_| Value::Undefined),
                _ => Ok(Value::Undefined),
            }
        }
        _ => Err(format!("{name} is not a function")),
    })
}

/// `utilityProcess`'s calls.
fn utility_process_call(name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "fork" => start_child("utility", &to_path(&arg(args, 0)), true),
        _ => Err(format!("{name} is not a function")),
    })
}

/// `app.commandLine`'s calls: the switches are the process's own arguments.
fn command_line_call(name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        // The host's own switch: whether the window may drop its document painter's Vello pool after a long still
        // stretch (scriptc-host-core window.rs). An app whose window must keep every GPU resource turns it off.
        "appendSwitch" if text(args, 0) == "scriptw-gpu-pool-idle-release" => {
            scriptc_host::core::window::set_gpu_pool_idle_release(text(args, 1) != "0");
            Ok(Value::Undefined)
        }
        "appendSwitch" | "appendArgument" | "removeSwitch" => Ok(Value::Undefined),
        "hasSwitch" => {
            let s = format!("--{}", text(args, 0));
            Ok(Value::Bool(std::env::args().any(|a| a == s || a.starts_with(&format!("{s}=")))))
        }
        "getSwitchValue" => {
            let s = format!("--{}=", text(args, 0));
            Ok(str_value(std::env::args().find_map(|a| a.strip_prefix(&s).map(str::to_string)).unwrap_or_default()))
        }
        _ => Err(format!("{name} is not a function")),
    })
}

/// `process.stdout`'s and `process.stderr`'s calls (with EventEmitter's).
fn stream_call(o: &Obj, fd: i32, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "write" => {
            let chunk = text(args, 0);
            let ok = if fd == 2 {
                let mut e = std::io::stderr();
                e.write_all(chunk.as_bytes()).and_then(|_| e.flush()).is_ok()
            } else {
                let mut out = std::io::stdout();
                out.write_all(chunk.as_bytes()).and_then(|_| out.flush()).is_ok()
            };
            // A callback (the last argument) runs once written.
            if let Some(cb) = args.iter().skip(1).find(|a| matches!(a, Value::Closure(_))) {
                queue(Task::Call { f: kept(std::slice::from_ref(cb)).pop().unwrap_or(Value::Undefined), args: Vec::new() });
            }
            Ok(Value::Bool(ok))
        }
        "end" => Ok(Value::Undefined),
        _ => return emitter_call(o, name, args),
    })
}

/// The methods an object of `kind` answers (`object_call_method`'s dispatcher's list), and whether it is an emitter (its
/// dispatcher falls back to emitter_call).
fn methods_of(kind: &Kind) -> Option<(&'static [&'static str], bool)> {
    Some(match kind {
        Kind::App => (APP_METHODS, true),
        Kind::Process => (PROCESS_METHODS, true),
        Kind::IpcMain => (IPC_MAIN_METHODS, true),
        Kind::IpcRenderer => (IPC_RENDERER_METHODS, true),
        Kind::Window(_) => (WINDOW_METHODS, true),
        Kind::WebContents(_) => (CONTENTS_METHODS, true),
        Kind::Child(_) => (CHILD_METHODS, true),
        Kind::Port => (PORT_METHODS, true),
        Kind::ContextBridge => (CONTEXT_BRIDGE_METHODS, false),
        Kind::UtilityProcess => (UTILITY_PROCESS_METHODS, false),
        Kind::Protocol => (PROTOCOL_METHODS, false),
        Kind::Shell => (SHELL_METHODS, false),
        Kind::Dialog => (DIALOG_METHODS, false),
        Kind::Menu(_) => (menu::MENU_METHODS, true),
        Kind::Clipboard => (desktop::CLIPBOARD_METHODS, false),
        Kind::PowerMonitor => (desktop::POWER_METHODS, true),
        Kind::Notification(_) => (desktop::NOTIFICATION_METHODS, true),
        Kind::SqliteDatabase(_) => (sqlite::DATABASE_METHODS, true),
        Kind::SqliteStatement(_) => (sqlite::STATEMENT_METHODS, true),
        Kind::CommandLine => (COMMAND_LINE_METHODS, false),
        Kind::Stream(_) => (STREAM_METHODS, true),
        _ => return None,
    })
}

fn named(name: &str, kind: impl FnOnce() -> Kind) -> Value {
    if let Some(r) = NAMED.with(|n| n.borrow().get(name).copied()) {
        return Value::Object(r);
    }
    let v = make(kind(), true);
    if let Value::Object(r) = v {
        NAMED.with(|n| n.borrow_mut().insert(name.to_string(), r));
    }
    v
}

fn named_obj(name: &str, kind: impl FnOnce() -> Kind) -> Rc<Obj> {
    obj_of(&named(name, kind)).expect("a named object of the layer's")
}

fn obj(id: u64) -> Option<Rc<Obj>> {
    OBJS.with(|o| o.borrow().get(&id).cloned())
}

fn obj_of(v: &Value) -> Option<Rc<Obj>> {
    match v {
        Value::Object(r) => objects::layer_object_id(*r).and_then(obj),
        _ => None,
    }
}

/// Says once per process thread that the app used something the native host does not serve.
fn note(what: &str) {
    let first = NOTED.with(|n| {
        let mut n = n.borrow_mut();
        let first = !n.iter().any(|k| k == what);
        if first {
            n.push(what.to_string());
        }
        first
    });
    if first {
        eprintln!("scriptw-electron: {what} is not served by the native host");
    }
}

/// <PREFIX>TRACE=1: the layer's traffic on stderr (each call on its objects, each task).
fn tracing() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| scriptc_host::core::config::var("TRACE").is_ok_and(|v| !v.is_empty() && v != "0"))
}

fn error(message: &str) -> String {
    abi::throw(values::new_error("Error", message))
}

fn arg(args: &[Value], i: usize) -> Value {
    args.get(i).cloned().unwrap_or(Value::Undefined)
}

fn text(args: &[Value], i: usize) -> String {
    match args.get(i) {
        None | Some(Value::Undefined) | Some(Value::Null) => String::new(),
        Some(v) => objects::to_display(v),
    }
}

fn member(v: &Value, name: &str) -> Value {
    match v {
        Value::Object(r) => objects::get(*r, name).unwrap_or(Value::Undefined),
        _ => Value::Undefined,
    }
}

fn number_or(v: &Value, default: f64) -> f64 {
    match v {
        Value::Number(n) => *n,
        _ => default,
    }
}

fn str_value(s: impl Into<String>) -> Value {
    Value::Str(s.into())
}

fn plain(props: &[(&str, Value)]) -> Value {
    let o = values::new_object();
    if let Value::Object(r) = o {
        for (k, v) in props {
            let _ = objects::set(r, k, v.clone());
        }
    }
    o
}

fn array(items: &[Value]) -> Value {
    values::new_array(items)
}

/// A value a promise settled with (a native subscriber's borrowed wire value).
fn from_wire(v: *const HostVal) -> Value {
    // SAFETY: the host hands a valid value for the call.
    let v = unsafe { &*v };
    match v.kind {
        abi::KIND_NULL => Value::Null,
        abi::KIND_BOOL => Value::Bool(v.flag != 0),
        abi::KIND_NUMBER => Value::Number(v.number),
        abi::KIND_STRING if v.len == 0 || v.str.is_null() => Value::Str(String::new()),
        // SAFETY: the string is the value's own for the call.
        abi::KIND_STRING => Value::Str(String::from_utf8_lossy(unsafe { std::slice::from_raw_parts(v.str, v.len) }).into_owned()),
        abi::KIND_OBJECT => Value::Object(v.r#ref),
        abi::KIND_CLOSURE => Value::Closure(v.r#ref),
        abi::KIND_PROGRAM => Value::Program(v.r#ref),
        // SAFETY: as the string's.
        abi::KIND_BIGINT => unsafe { abi::value_from_wire(v) },
        _ => Value::Undefined,
    }
}

/// An error's `Name: message` (another value as it prints).
fn error_text(v: &Value) -> String {
    if let Value::Object(r) = v
        && let Ok(Value::Str(message)) = objects::get(*r, "message")
    {
        let name = match objects::get(*r, "name") {
            Ok(Value::Str(n)) if !n.is_empty() => n,
            _ => "Error".to_string(),
        };
        return format!("{name}: {message}");
    }
    values::inspect(v, 0).unwrap_or_else(|| objects::to_display(v))
}

/// A call's failure as a value: the program's pending exception, else an Error with the host's message.
fn failure_value(e: &str) -> Value {
    if e.is_empty()
        && let Some(v) = abi::take_exception()
    {
        return v;
    }
    values::new_error("Error", if e.is_empty() { "the call threw" } else { e })
}

/// A call into the program that may throw, reported as an uncaught exception is.
fn call_reported(f: &Value, this: Option<u64>, args: &[Value], context: &str) -> Option<Value> {
    match values::call_value(f, this, args) {
        Ok(v) => Some(v),
        Err(e) if e.is_empty() => {
            dom::report_exception(context);
            None
        }
        Err(e) => {
            eprintln!("Uncaught TypeError: {e} (in {context})");
            None
        }
    }
}

// ---- events (Node's EventEmitter) -----------------------------------------------------------------------------------

fn listen(o: &Obj, event: &str, f: &Value, once: bool, prepend: bool) {
    values::retain_value(f);
    let entry = (event.to_string(), f.clone(), once);
    let mut l = o.listeners.borrow_mut();
    if prepend { l.insert(0, entry) } else { l.push(entry) }
}

fn unlisten(o: &Obj, event: &str, f: &Value) {
    let removed = {
        let mut l = o.listeners.borrow_mut();
        l.iter().position(|(e, g, _)| e == event && values::strict_equal(g, f)).map(|i| l.remove(i))
    };
    if let Some((_, g, _)) = removed {
        values::release_value(g);
    }
}

fn listener_count(o: &Obj, event: &str) -> usize {
    o.listeners.borrow().iter().filter(|(e, _, _)| e == event).count()
}

/// Calls `event`'s listeners in order (a `once` listener taken off first). One that throws is reported and the rest
/// still run. Whether any listened. The listeners run as one callback, as Node's `emit` calls them from one native
/// callback: the microtasks they queue run after the last (abi.rs callback_scope).
fn emit(o: &Obj, event: &str, args: &[Value]) -> bool {
    abi::callback_scope(|| emit_each(o, event, args))
}

fn emit_each(o: &Obj, event: &str, args: &[Value]) -> bool {
    let due: Vec<(Value, bool)> = {
        let mut l = o.listeners.borrow_mut();
        let due = l.iter().filter(|(e, _, _)| e == event).map(|(_, f, once)| (f.clone(), *once)).collect();
        l.retain(|(e, _, once)| !(e == event && *once));
        due
    };
    for (f, once) in &due {
        call_reported(f, Some(o.r), args, &format!("'{event}' listener"));
        if *once {
            values::release_value(f.clone());
        }
    }
    !due.is_empty()
}

fn emitter_call(o: &Obj, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let event = text(args, 0);
    let this = Ok(Value::Object(o.r));
    Some(match name {
        "on" | "addListener" => {
            listen(o, &event, &arg(args, 1), false, false);
            this
        }
        "once" => {
            listen(o, &event, &arg(args, 1), true, false);
            this
        }
        "prependListener" => {
            listen(o, &event, &arg(args, 1), false, true);
            this
        }
        "prependOnceListener" => {
            listen(o, &event, &arg(args, 1), true, true);
            this
        }
        "off" | "removeListener" => {
            unlisten(o, &event, &arg(args, 1));
            this
        }
        "removeAllListeners" => {
            let all = matches!(args.first(), None | Some(Value::Undefined));
            let gone: Vec<Value> = {
                let mut l = o.listeners.borrow_mut();
                let gone = l.iter().filter(|(e, _, _)| all || *e == event).map(|(_, f, _)| f.clone()).collect();
                l.retain(|(e, _, _)| !(all || *e == event));
                gone
            };
            for f in gone {
                values::release_value(f);
            }
            this
        }
        "emit" => Ok(Value::Bool(emit(o, &event, args.get(1..).unwrap_or(&[])))),
        "listenerCount" => Ok(Value::Number(listener_count(o, &event) as f64)),
        "listeners" | "rawListeners" => {
            let fs: Vec<Value> = o.listeners.borrow().iter().filter(|(e, _, _)| *e == event).map(|(_, f, _)| f.clone()).collect();
            Ok(array(&fs))
        }
        "eventNames" => {
            let mut names: Vec<String> = o.listeners.borrow().iter().map(|(e, _, _)| e.clone()).collect();
            names.dedup();
            Ok(array(&names.into_iter().map(Value::Str).collect::<Vec<_>>()))
        }
        "setMaxListeners" => this,
        "getMaxListeners" => Ok(Value::Number(10.0)),
        _ => return None,
    })
}

// ---- the app's state (the main thread's) ----------------------------------------------------------------------------

/// A layer of the app the generated registry names: its kind (preload, renderer, utility, worker), its file in the
/// app's output tree, the source file it was compiled from, a renderer's page, and its loader.
struct Registered {
    kind: String,
    output: String,
    source: String,
    page: String,
    load: Value,
}

struct WinState {
    id: u32,
    win: u64,
    contents: u64,
    show: bool,
    width: f64,
    height: f64,
    title: String,
    preload: Option<String>,
    /// webPreferences.webSecurity is not false.
    web_security: bool,
    url: String,
    destroyed: bool,
    /// Its `close` was emitted and not prevented: the close that follows emits only `closed`.
    close_emitted: bool,
    /// The program hid it (`win.hide()`).
    hidden: bool,
    /// A load in progress: its promise and the layers still to run.
    loading: Option<(u64, VecDeque<usize>)>,
    /// `webContents.setWindowOpenHandler`'s handler (held).
    open_handler: Option<Value>,
}

struct ChildState {
    id: u32,
    obj: u64,
    worker: u64,
    electron: bool,
    exited: bool,
}

enum Task {
    Ready,
    Invoke { window: u32, channel: String, args: Vec<Value>, promise: u64 },
    ToMain { window: u32, channel: String, args: Vec<Value> },
    ToRenderer { channel: String, args: Vec<Value> },
    Exec { code: String, promise: u64 },
    NextLayer(u32),
    Emit { obj: u64, event: String, args: Vec<Value> },
    Call { f: Value, args: Vec<Value> },
    /// A page's fetch() of a scheme the app handles: its handler called with the Request (both held).
    Scheme { handler: Value, request: Value, promise: u64 },
    /// Work for a later turn (a dialog, once the call that asked for it has returned its promise).
    Later(&'static str, Box<dyn FnOnce()>),
    Quit(i32),
}

/// What a promise the program answered settles: a page's layer loaded, an invoke's or an executeJavaScript's
/// promise.
enum Pending {
    Layer(u32),
    Invoke { channel: String, promise: u64 },
    Exec(u64),
    /// A scheme handler's answer, for the fetch of `url`.
    Scheme { url: String, promise: u64 },
    /// A scheme handler's answer for the page a window loads (loadURL).
    Page { win: u32, url: String },
}

#[derive(Default)]
struct AppState {
    name: String,
    version: String,
    electron: String,
    main: String,
    main_source: String,
    layers: Vec<Registered>,
    started: bool,
    ready: bool,
    /// A page's scripts have started (its preload first): the main process's load is over (an exception nothing catches
    /// no longer ends it).
    page_started: bool,
    when_ready: Vec<u64>,
    /// The folders the app set (`app.setPath`).
    paths: std::collections::BTreeMap<String, String>,
    tasks: VecDeque<Task>,
    windows: Vec<WinState>,
    page: Option<String>,
    handlers: HashMap<String, (Value, bool)>,
    /// `protocol.handle`'s handlers, by scheme (held).
    protocols: HashMap<String, Value>,
    children: Vec<ChildState>,
    next_child: u32,
    quitting: bool,
    /// Promises followed (the program's, held until they settle), by subscriber context.
    pending: HashMap<usize, (Pending, u64)>,
    next_pending: usize,
}

thread_local! {
    static APP: RefCell<AppState> = RefCell::new(AppState::default());
}

fn with_app<R>(f: impl FnOnce(&mut AppState) -> R) -> R {
    APP.with(|a| f(&mut a.borrow_mut()))
}

fn queue(t: Task) {
    with_app(|a| a.tasks.push_back(t));
}

/// Values a task keeps until it runs.
fn kept(args: &[Value]) -> Vec<Value> {
    for a in args {
        values::retain_value(a);
    }
    args.to_vec()
}

fn let_go(args: Vec<Value>) {
    for a in args {
        values::release_value(a);
    }
}

/// A new promise the layer holds until it settles it ([`resolve`], [`reject`]).
fn promise() -> u64 {
    let Value::Object(p) = values::new_promise() else { return 0 };
    objects::retain(p);
    p
}

fn resolve(p: u64, v: &Value) {
    values::settle(p, false, v);
    objects::release(p);
}

fn reject(p: u64, v: &Value) {
    values::settle(p, true, v);
    objects::release(p);
}

/// Follows what the program answered: a promise (held until it settles), else the value at once.
fn follow(v: &Value, then: Pending) {
    if let Value::Object(p) = v
        && values::is_promise(*p)
    {
        objects::retain(*p);
        let ctx = with_app(|a| {
            a.next_pending += 1;
            a.pending.insert(a.next_pending, (then, *p));
            a.next_pending
        });
        values::subscribe(*p, settled, ctx);
        return;
    }
    finish(then, false, v);
}

unsafe extern "C" fn settled(ctx: *mut c_void, rejected: i32, v: *const HostVal) {
    let Some((then, from)) = with_app(|a| a.pending.remove(&(ctx as usize))) else { return };
    finish(then, rejected != 0, &from_wire(v));
    objects::release(from);
}

fn finish(then: Pending, rejected: bool, v: &Value) {
    match then {
        Pending::Layer(window) => {
            if rejected {
                eprintln!("Uncaught (in promise) {} (in a page script)", error_text(v));
            }
            queue(Task::NextLayer(window));
        }
        Pending::Invoke { channel, promise } => {
            if rejected {
                reject(promise, &values::new_error("Error", &format!("Error invoking remote method '{channel}': {}", error_text(v))));
            } else {
                resolve(promise, v);
            }
        }
        Pending::Exec(promise) => {
            if rejected { reject(promise, v) } else { resolve(promise, v) }
        }
        Pending::Page { win, url } => match (rejected, scriptc_host::core::modules::take_response_body(v)) {
            (false, Some((status, body))) if (200..300).contains(&status) => body.then(move |bytes| match bytes {
                Ok(bytes) => page_arrived(win, &url, String::from_utf8_lossy(&bytes).into_owned()),
                Err(e) => page_failed(win, &url, -2, "ERR_FAILED", &e),
            }),
            (false, Some((status, _))) => page_failed(win, &url, -379, "ERR_HTTP_RESPONSE_CODE_FAILURE", &format!("the handler answered {status}")),
            (true, _) => page_failed(win, &url, -2, "ERR_FAILED", &error_text(v)),
            (false, None) => {
                let what = values::inspect(v, 0).unwrap_or_else(|| objects::to_display(v));
                page_failed(win, &url, -2, "ERR_FAILED", &format!("the handler answered {what}, not a Response"))
            }
        },
        // The page's fetch sees a network error for a handler that threw or answered something other than a Response,
        // as Electron's renderer does; the reason goes to stderr.
        Pending::Scheme { url, promise } => {
            if let Some(answer) = scriptc_host::core::modules::scheme_answer(v, &url).filter(|_| !rejected) {
                resolve(promise, &answer);
            } else {
                let why = if rejected { error_text(v) } else { format!("the handler answered {}, not a Response", values::inspect(v, 0).unwrap_or_else(|| objects::to_display(v))) };
                eprintln!("scriptw-electron: protocol handler for {url}: {why}");
                reject(promise, &values::new_error("TypeError", "Failed to fetch"));
            }
        }
    }
}

// ---- paths (node:path, POSIX) ----------------------------------------------------------------------------------------

/// Whether a renderer layer's page is a URL (`egen://app/`) and not a file of the app.
fn is_url(page: &str) -> bool {
    page.split_once("://").is_some_and(|(scheme, _)| !scheme.is_empty() && scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c)))
}

/// A layer's page as registered: a URL as it is written, a file by its normal path.
fn page_name(page: &str) -> String {
    if is_url(page) { page.to_string() } else { normalize(page) }
}

fn normalize(p: &str) -> String {
    let abs = p.starts_with('/');
    let mut out: Vec<&str> = Vec::new();
    for seg in p.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                if out.last().is_some_and(|s| *s != "..") {
                    out.pop();
                } else if !abs {
                    out.push("..");
                }
            }
            s => out.push(s),
        }
    }
    let body = out.join("/");
    let mut s = if abs { format!("/{body}") } else if body.is_empty() { ".".to_string() } else { body };
    if p.len() > 1 && p.ends_with('/') && !s.ends_with('/') {
        s.push('/');
    }
    s
}

fn join(parts: &[String]) -> String {
    let j = parts.iter().filter(|p| !p.is_empty()).cloned().collect::<Vec<_>>().join("/");
    if j.is_empty() { ".".into() } else { normalize(&j) }
}

fn cwd() -> String {
    std::env::current_dir().map(|d| d.to_string_lossy().into_owned()).unwrap_or_else(|_| "/".into())
}

fn resolve_path(parts: &[String]) -> String {
    let mut acc = String::new();
    for p in parts.iter().rev() {
        if p.is_empty() {
            continue;
        }
        acc = if acc.is_empty() { p.clone() } else { format!("{p}/{acc}") };
        if p.starts_with('/') {
            break;
        }
    }
    if !acc.starts_with('/') {
        acc = if acc.is_empty() { cwd() } else { format!("{}/{acc}", cwd()) };
    }
    let n = normalize(&acc);
    if n.len() > 1 { n.trim_end_matches('/').to_string() } else { n }
}

fn dirname(p: &str) -> String {
    let t = p.trim_end_matches('/');
    if t.is_empty() {
        return if p.starts_with('/') { "/".into() } else { ".".into() };
    }
    match t.rfind('/') {
        Some(i) => {
            let d = t[..i].trim_end_matches('/');
            if d.is_empty() { "/".into() } else { d.into() }
        }
        None => ".".into(),
    }
}

fn basename(p: &str, ext: Option<&str>) -> String {
    let t = p.trim_end_matches('/');
    let b = t.rsplit('/').next().unwrap_or("");
    match ext {
        Some(e) if !e.is_empty() && b.len() > e.len() && b.ends_with(e) => b[..b.len() - e.len()].to_string(),
        _ => b.to_string(),
    }
}

fn extname(p: &str) -> String {
    let b = basename(p, None);
    match b.rfind('.') {
        Some(i) if i > 0 => b[i..].to_string(),
        _ => String::new(),
    }
}

/// `to` relative to `from` (both made absolute).
fn relative(from: &str, to: &str) -> String {
    let (f, t) = (resolve_path(&[from.to_string()]), resolve_path(&[to.to_string()]));
    let fs: Vec<&str> = f.split('/').filter(|s| !s.is_empty()).collect();
    let ts: Vec<&str> = t.split('/').filter(|s| !s.is_empty()).collect();
    let common = fs.iter().zip(&ts).take_while(|(a, b)| a == b).count();
    let mut out: Vec<&str> = vec![".."; fs.len() - common];
    out.extend(&ts[common..]);
    out.join("/")
}

/// A path from a string, a `file:` URL string, or a URL object.
fn to_path(v: &Value) -> String {
    let s = objects::url_href(v).unwrap_or_else(|| objects::to_display(v));
    if s.starts_with("file:") {
        if let Some(p) = scriptc_host::core::url::Url::parse(&s).ok().and_then(|u| u.to_file_path().ok()) {
            return p.to_string_lossy().into_owned();
        }
    }
    s
}

fn file_url(path: &str) -> String {
    scriptc_host::core::url::Url::from_file_path(path).map(|u| u.to_string()).unwrap_or_else(|_| format!("file://{path}"))
}

/// The app's root (`app.getAppPath()`): <PREFIX>APP_ROOT, else the executable's folder.
fn root() -> String {
    scriptc_host::core::config::var("APP_ROOT")
        .ok()
        .filter(|s| !s.is_empty())
        .or_else(|| scriptc_host::core::exe_dir().map(|d| d.to_string_lossy().into_owned()))
        .map(|s| resolve_path(&[s]))
        .unwrap_or_else(cwd)
}

/// The registered layer of `kind` a path names: as the app's output tree names it (under the root, or relative to it),
/// or as a compiled module computed it from its own source file. On the native lane `import.meta.url` is the module's
/// source file, so `new URL("../worker/index.cjs", import.meta.url)` in src/main/index.ts names src/worker/index.cjs,
/// which is out/worker/index.cjs beside out/main/index.js.
fn find_layer(kind: &str, path: &str) -> Option<usize> {
    let root = root();
    let p = normalize(path);
    with_app(|a| {
        let mut candidates = Vec::new();
        if let Some(rel) = p.strip_prefix(&format!("{root}/")) {
            candidates.push(rel.to_string());
        }
        if !p.starts_with('/') {
            candidates.push(p.clone());
        }
        let pairs = a.layers.iter().map(|l| (l.source.as_str(), l.output.as_str())).chain(std::iter::once((a.main_source.as_str(), a.main.as_str())));
        for (src, out) in pairs {
            if src.is_empty() || !p.starts_with('/') {
                continue;
            }
            let rest = relative(&dirname(src), &p);
            candidates.push(normalize(&format!("{}/{rest}", dirname(out))));
        }
        a.layers.iter().position(|l| l.kind == kind && candidates.iter().any(|c| *c == l.output))
    })
}

// ---- the modules ---------------------------------------------------------------------------------------------------

fn module_export(spec: &str, name: &str) -> Option<Value> {
    let base = spec.strip_prefix("node:").unwrap_or(spec);
    match base {
        "electron" | "electron/main" | "electron/renderer" | "electron/common" | "electron/utility" => Some(electron_export(name)),
        "path" | "path/posix" => Some(path_export(name)),
        "url" => Some(url_export(name)),
        "worker_threads" => Some(worker_threads_export(name)),
        "sqlite" => Some(sqlite::module_export(name)),
        "process" => Some(match name {
            "default" | "*" => process(),
            other => member(&process(), other),
        }),
        "scriptw:electron-native" => Some(native_export(name)),
        _ => None,
    }
}

fn electron_export(name: &str) -> Value {
    match name {
        "app" => named("app", || Kind::App),
        "BrowserWindow" => named("BrowserWindow", || Kind::WindowCtor),
        "ipcMain" => named("ipcMain", || Kind::IpcMain),
        "ipcRenderer" => named("ipcRenderer", || Kind::IpcRenderer),
        "contextBridge" => named("contextBridge", || Kind::ContextBridge),
        "utilityProcess" => named("utilityProcess", || Kind::UtilityProcess),
        "protocol" => named("protocol", || Kind::Protocol),
        "shell" => named("shell", || Kind::Shell),
        "dialog" => named("dialog", || Kind::Dialog),
        "Menu" => menu::menu_ctor(),
        "MenuItem" => menu::menu_item_ctor(),
        "clipboard" => named("clipboard", || Kind::Clipboard),
        "powerMonitor" => desktop::power_monitor(),
        "Notification" => desktop::notification_ctor(),
        "default" | "*" => named("electron", || Kind::Namespace("electron")),
        other => {
            note(&format!("electron.{other}"));
            Value::Undefined
        }
    }
}

fn strings(args: &[Value]) -> Vec<String> {
    args.iter().map(|a| objects::to_display(a)).collect()
}

fn path_export(name: &str) -> Value {
    match name {
        "join" => func(|_, a| Ok(str_value(join(&strings(a))))),
        "resolve" => func(|_, a| Ok(str_value(resolve_path(&strings(a))))),
        "normalize" => func(|_, a| Ok(str_value(normalize(&text(a, 0))))),
        "isAbsolute" => func(|_, a| Ok(Value::Bool(text(a, 0).starts_with('/')))),
        "dirname" => func(|_, a| Ok(str_value(dirname(&text(a, 0))))),
        "basename" => func(|_, a| {
            let ext = text(a, 1);
            Ok(str_value(basename(&text(a, 0), Some(ext.as_str()))))
        }),
        "extname" => func(|_, a| Ok(str_value(extname(&text(a, 0))))),
        "relative" => func(|_, a| Ok(str_value(relative(&text(a, 0), &text(a, 1))))),
        "sep" => str_value("/"),
        "delimiter" => str_value(":"),
        "default" | "*" | "posix" => named("path", || Kind::Namespace("path")),
        other => {
            note(&format!("path.{other}"));
            Value::Undefined
        }
    }
}

fn url_export(name: &str) -> Value {
    match name {
        "fileURLToPath" => func(|_, a| {
            let s = objects::url_href(&arg(a, 0)).unwrap_or_else(|| text(a, 0));
            match scriptc_host::core::url::Url::parse(&s).ok().filter(|u| u.scheme() == "file").and_then(|u| u.to_file_path().ok()) {
                Some(p) => Ok(str_value(p.to_string_lossy())),
                None => Err(abi::throw(values::new_error("TypeError", "The URL must be of scheme file"))),
            }
        }),
        "pathToFileURL" => func(|_, a| {
            let href = file_url(&resolve_path(&[text(a, 0)]));
            match objects::global("URL")? {
                Value::Object(ctor) => objects::construct(ctor, &[Value::Str(href)]),
                _ => Ok(Value::Str(href)),
            }
        }),
        "URL" | "URLSearchParams" => objects::global(name).unwrap_or(Value::Undefined),
        "default" | "*" => named("url", || Kind::Namespace("url")),
        other => {
            note(&format!("url.{other}"));
            Value::Undefined
        }
    }
}

fn worker_threads_export(name: &str) -> Value {
    match name {
        "Worker" => named("Worker", || Kind::NodeWorkerCtor),
        "parentPort" if workers::in_worker() => named("parentPort:node", || Kind::Port),
        "parentPort" => Value::Null,
        "isMainThread" => Value::Bool(!workers::in_worker()),
        "threadId" => Value::Number(if workers::in_worker() { 1.0 } else { 0.0 }),
        "workerData" => {
            if workers::in_worker() {
                note("worker_threads.workerData");
            }
            Value::Null
        }
        "default" | "*" => named("worker_threads", || Kind::Namespace("worker_threads")),
        other => {
            note(&format!("worker_threads.{other}"));
            Value::Undefined
        }
    }
}

/// The generated registry's module (the app's `.scriptw-native/layers.ts` imports it).
fn native_export(name: &str) -> Value {
    match name {
        "configure" => func(|_, a| {
            let o = arg(a, 0);
            let field = |k: &str| match member(&o, k) {
                Value::Str(s) => s,
                _ => String::new(),
            };
            let (n, v, e, m, s) = (field("name"), field("version"), field("electron"), field("main"), field("mainSource"));
            // A test build (the generator's testHooks): the dialog and shell test variables are honoured.
            if matches!(member(&o, "testHooks"), Value::Bool(true)) {
                TEST_HOOKS.store(true, Ordering::Relaxed);
            }
            *locked(&UA_DEFAULT) = default_user_agent(&n, &v, &e);
            with_app(|app| {
                app.name = n;
                app.version = v;
                app.electron = e;
                app.main = normalize(&m);
                app.main_source = s;
            });
            Ok(Value::Undefined)
        }),
        "registerPage" | "registerChild" => func(|_, a| {
            let load = arg(a, 4);
            values::retain_value(&load);
            let r = Registered { kind: text(a, 0), output: normalize(&text(a, 1)), source: text(a, 2), page: page_name(&text(a, 3)), load };
            with_app(|app| app.layers.push(r));
            Ok(Value::Undefined)
        }),
        // A child's message to its parent arrived (the loader's onmessage): the Child object's `message`.
        "fromChild" => func(|_, a| {
            let id = number_or(&arg(a, 0), -1.0) as u32;
            if let Some(o) = child_obj(id) {
                emit(&o, "message", &[arg(a, 1)]);
            }
            Ok(Value::Undefined)
        }),
        "childError" => func(|_, a| {
            let id = number_or(&arg(a, 0), -1.0) as u32;
            if let Some(o) = child_obj(id) {
                let message = text(a, 1);
                eprintln!("scriptw-electron: a child layer threw: {message}");
                emit(&o, "error", &[values::new_error("Error", &message)]);
            }
            Ok(Value::Undefined)
        }),
        // In a child: its parent's message (the piece's own onmessage), to whichever port the child listens on.
        "toPort" => func(|_, a| {
            let data = arg(a, 0);
            if let Some(r) = NAMED.with(|n| n.borrow().get("parentPort:electron").copied())
                && let Some(o) = objects::layer_object_id(r).and_then(obj)
            {
                emit(&o, "message", &[plain(&[("data", data.clone()), ("ports", array(&[]))])]);
            }
            if let Some(r) = NAMED.with(|n| n.borrow().get("parentPort:node").copied())
                && let Some(o) = objects::layer_object_id(r).and_then(obj)
            {
                emit(&o, "message", &[data]);
            }
            Ok(Value::Undefined)
        }),
        "abi" => Value::Number(1.0),
        "default" | "*" => named("scriptw:electron-native", || Kind::Namespace("scriptw:electron-native")),
        other => {
            note(&format!("scriptw:electron-native.{other}"));
            Value::Undefined
        }
    }
}

// ---- process -------------------------------------------------------------------------------------------------------

fn process() -> Value {
    named("process", || Kind::Process)
}

fn platform() -> &'static str {
    match std::env::consts::OS {
        "macos" => "darwin",
        "windows" => "win32",
        other => other,
    }
}

fn arch() -> &'static str {
    match std::env::consts::ARCH {
        "aarch64" => "arm64",
        "x86_64" => "x64",
        "x86" => "ia32",
        other => other,
    }
}

fn exe_path() -> String {
    std::env::current_exe().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default()
}

fn started() -> std::time::Instant {
    static T: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
    *T.get_or_init(std::time::Instant::now)
}

/// `process.versions.node` (and `process.version`): the Node release whose behavior scriptw's Node library is built
/// and checked against, the runtime's own answer (SCR_NODE_COMPAT_VERSION in packages/runtime/src/scr_lib.c, from
/// internal/compatibility/node-v24.json). No Node runs here; `chrome` and `v8` stay empty, as no Chromium or V8 does.
const NODE_TARGET: &str = "24.22.1";

fn process_get(name: &str) -> Value {
    match name {
        "argv" => {
            let mut argv: Vec<Value> = vec![Value::Str(exe_path())];
            if !workers::in_worker() {
                argv.extend(std::env::args().skip(1).map(Value::Str));
            }
            array(&argv)
        }
        "argv0" | "execPath" => str_value(exe_path()),
        "execArgv" => array(&[]),
        "platform" => str_value(platform()),
        "arch" => str_value(arch()),
        "pid" => Value::Number(std::process::id() as f64),
        "ppid" => Value::Number(0.0),
        "version" => str_value(format!("v{NODE_TARGET}")),
        "versions" => {
            let electron = with_app(|a| a.electron.clone());
            plain(&[
                ("electron", str_value(electron)),
                ("scriptw", str_value(env!("CARGO_PKG_VERSION"))),
                ("node", str_value(NODE_TARGET)),
                ("chrome", str_value("")),
                ("v8", str_value("")),
            ])
        }
        "env" => {
            let vars: Vec<(String, Value)> = std::env::vars().map(|(k, v)| (k, Value::Str(v))).collect();
            let o = values::new_object();
            if let Value::Object(r) = o {
                for (k, v) in vars {
                    let _ = objects::set(r, &k, v);
                }
            }
            o
        }
        "type" => str_value(if workers::in_worker() { "utility" } else { "browser" }),
        "resourcesPath" => str_value(resources_path()),
        "stdout" => named("stdout", || Kind::Stream(1)),
        "stderr" => named("stderr", || Kind::Stream(2)),
        "parentPort" if workers::in_worker() => named("parentPort:electron", || Kind::Port),
        "title" => str_value(with_app(|a| a.name.clone())),
        "contextIsolated" | "sandboxed" | "mas" | "windowsStore" | "defaultApp" => Value::Bool(false),
        "isMainFrame" => Value::Bool(true),
        "noDeprecation" | "throwDeprecation" | "traceDeprecation" => Value::Bool(false),
        _ => Value::Undefined,
    }
}

fn process_call(o: &Obj, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "cwd" => Ok(str_value(cwd())),
        "exit" => exit_now(number_or(&arg(args, 0), 0.0) as i32),
        "nextTick" => {
            queue(Task::Call { f: kept(&args[..args.len().min(1)]).pop().unwrap_or(Value::Undefined), args: kept(args.get(1..).unwrap_or(&[])) });
            Ok(Value::Undefined)
        }
        "uptime" => Ok(Value::Number(started().elapsed().as_secs_f64())),
        "hrtime" => {
            let t = started().elapsed();
            Ok(array(&[Value::Number(t.as_secs() as f64), Value::Number(t.subsec_nanos() as f64)]))
        }
        "memoryUsage" => Ok(plain(&[("rss", Value::Number(0.0)), ("heapTotal", Value::Number(0.0)), ("heapUsed", Value::Number(0.0)), ("external", Value::Number(0.0))])),
        "getSystemVersion" => Ok(str_value("")),
        _ => return emitter_call(o, name, args),
    })
}

fn exit_now(code: i32) -> ! {
    single::release();
    let _ = std::io::stdout().flush();
    let _ = std::io::stderr().flush();
    abi::exiting();
    std::process::exit(code)
}

// ---- app -----------------------------------------------------------------------------------------------------------

fn app_obj() -> Rc<Obj> {
    named_obj("app", || Kind::App)
}

/// userData as it was when the first page loaded: where the page's storage is kept, for every thread (Layer::data_dir).
static DATA_DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

fn keep_data_dir() {
    if let Some(dir) = user_dir("userData") {
        let _ = DATA_DIR.set(PathBuf::from(dir));
    }
}

fn user_dir(name: &str) -> Option<String> {
    if let Some(set) = with_app(|a| a.paths.get(name).cloned()) {
        return Some(set);
    }
    let home = scriptc_host::core::home_dir()?.to_string_lossy().into_owned();
    let app = with_app(|a| a.name.clone());
    let app_data = if cfg!(target_os = "macos") {
        format!("{home}/Library/Application Support")
    } else if cfg!(windows) {
        std::env::var("APPDATA").unwrap_or_else(|_| format!("{home}/AppData/Roaming"))
    } else {
        std::env::var("XDG_CONFIG_HOME").unwrap_or_else(|_| format!("{home}/.config"))
    };
    Some(match name {
        "home" => home,
        "appData" => app_data,
        // Chromium's `--user-data-dir=<dir>` switch, which Electron takes as userData (and sessionData) too.
        "userData" | "sessionData" => std::env::args()
            .find_map(|a| a.strip_prefix("--user-data-dir=").filter(|d| !d.is_empty()).map(str::to_string))
            .unwrap_or_else(|| format!("{app_data}/{app}")),
        "temp" => std::env::temp_dir().to_string_lossy().trim_end_matches('/').to_string(),
        "exe" | "module" => exe_path(),
        "desktop" => format!("{home}/Desktop"),
        "documents" => format!("{home}/Documents"),
        "downloads" => format!("{home}/Downloads"),
        "music" => format!("{home}/Music"),
        "pictures" => format!("{home}/Pictures"),
        "videos" => format!("{home}/Movies"),
        "logs" if cfg!(target_os = "macos") => format!("{home}/Library/Logs/{app}"),
        "logs" => format!("{app_data}/{app}/logs"),
        _ => return None,
    })
}

/// A second instance's message (single.rs): the app hears `second-instance` with its argv, working directory and data.
fn second_instance(text: String) {
    let Ok(m) = values::json_parse(&[Value::Str(text)]) else { return };
    // Read from the message, which holds them until this turn ends (a fresh object's count drops then, not here).
    let (argv, cwd, data) = (member(&m, "argv"), member(&m, "cwd"), member(&m, "data"));
    emit(&app_obj(), "second-instance", &[plain(&[]), argv, cwd, data]);
}

fn app_call(o: &Obj, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "whenReady" => {
            let p = promise();
            if with_app(|a| a.ready) {
                resolve(p, &Value::Undefined);
            } else {
                with_app(|a| a.when_ready.push(p));
            }
            Ok(Value::Object(p))
        }
        "isReady" => Ok(Value::Bool(with_app(|a| a.ready))),
        "quit" => {
            if !with_app(|a| std::mem::replace(&mut a.quitting, true)) {
                queue(Task::Quit(0));
            }
            Ok(Value::Undefined)
        }
        "exit" => exit_now(number_or(&arg(args, 0), 0.0) as i32),
        "getAppPath" => Ok(str_value(root())),
        "getPath" => {
            let which = text(args, 0);
            match user_dir(&which) {
                Some(p) => Ok(str_value(p)),
                None => Err(error(&format!("Failed to get '{which}' path"))),
            }
        }
        "setPath" => {
            let (which, path) = (text(args, 0), text(args, 1));
            if user_dir(&which).is_none() {
                return Some(Err(error(&format!("Failed to set '{which}' path"))));
            }
            if !Path::new(&path).is_absolute() {
                return Some(Err(error("Path must be absolute")));
            }
            with_app(|a| a.paths.insert(which, path));
            Ok(Value::Undefined)
        }
        "getName" => Ok(str_value(with_app(|a| a.name.clone()))),
        "setName" => {
            let n = text(args, 0);
            with_app(|a| a.name = n);
            Ok(Value::Undefined)
        }
        "getVersion" => Ok(str_value(with_app(|a| a.version.clone()))),
        "getLocale" | "getSystemLocale" => Ok(str_value(std::env::var("LANG").ok().and_then(|l| l.split('.').next().map(|s| s.replace('_', "-"))).filter(|s| !s.is_empty() && s != "C").unwrap_or_else(|| "en-US".into()))),
        "requestSingleInstanceLock" => {
            let data = arg(args, 0);
            let Some(user_data) = user_dir("userData") else { return Some(Ok(Value::Bool(true))) };
            // What a second instance sends the holder: its argv (as process.argv has it), working directory and data.
            let message = || {
                let argv: Vec<Value> = std::iter::once(exe_path()).chain(std::env::args().skip(1)).map(Value::Str).collect();
                let cwd = std::env::current_dir().map(|d| d.to_string_lossy().into_owned()).unwrap_or_default();
                let m = plain(&[("argv", array(&argv)), ("cwd", str_value(cwd)), ("data", data.clone())]);
                match values::json_stringify(std::slice::from_ref(&m)) {
                    Ok(Value::Str(s)) => s,
                    _ => String::new(),
                }
            };
            match single::request(std::path::Path::new(&user_data), message, second_instance) {
                Ok(got) => Ok(Value::Bool(got)),
                Err(e) => {
                    // Electron answers true when it cannot take its lock (the app runs); so does this, with a note.
                    eprintln!("scriptw-electron: app.requestSingleInstanceLock(): {user_data}: {e}; answering true");
                    Ok(Value::Bool(true))
                }
            }
        }
        "hasSingleInstanceLock" => Ok(Value::Bool(single::held())),
        "releaseSingleInstanceLock" => {
            single::release();
            Ok(Value::Undefined)
        }
        "setAppUserModelId" | "disableHardwareAcceleration" | "focus" | "setAboutPanelOptions" => Ok(Value::Undefined),
        // Electron answers whether the call succeeded: an executable registers no URL scheme with the system (a bundle's
        // Info.plist names the schemes it opens), so the answer is false.
        "setAsDefaultProtocolClient" | "removeAsDefaultProtocolClient" | "isDefaultProtocolClient" => Ok(Value::Bool(false)),
        "hide" | "show" | "relaunch" | "addRecentDocument" | "clearRecentDocuments" | "setLoginItemSettings" => {
            note(&format!("app.{name}()"));
            Ok(Value::Undefined)
        }
        // Electron answers whether the badge was set; this host sets none.
        "setBadgeCount" => {
            note(&format!("app.{name}()"));
            Ok(Value::Bool(false))
        }
        _ => return emitter_call(o, name, args),
    })
}

fn app_get(name: &str) -> Value {
    match name {
        "name" => str_value(with_app(|a| a.name.clone())),
        "isPackaged" => Value::Bool(true),
        "commandLine" => named("commandLine", || Kind::CommandLine),
        "userAgentFallback" => str_value(user_agent_fallback()),
        _ => Value::Undefined,
    }
}

// ---- the user agent -------------------------------------------------------------------------------------------------

/// `app.userAgentFallback` as the app set it; its default (the app's name and versions, once configured); and
/// `webContents.setUserAgent`'s. Process-wide: a worker's `navigator.userAgent` reads them too.
static UA_FALLBACK: Mutex<Option<String>> = Mutex::new(None);
static UA_DEFAULT: Mutex<String> = Mutex::new(String::new());
static UA_PAGE: Mutex<Option<String>> = Mutex::new(None);

fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Electron's own default, which the app's pages were written against: libraries pick their code by its AppleWebKit and
/// Chrome parts. Chrome's major version goes up by two with each Electron major (Electron 20 has 104, 44 has 152); the
/// rest of the number is not known here.
fn default_user_agent(name: &str, version: &str, electron: &str) -> String {
    let chrome = match electron.split('.').next().and_then(|m| m.parse::<u32>().ok()) {
        Some(major) if major >= 20 => format!("Chrome/{}.0.0.0 ", 2 * major + 64),
        _ => String::new(),
    };
    format!("Mozilla/5.0 ({}) AppleWebKit/537.36 (KHTML, like Gecko) {name}/{version} {chrome}Electron/{electron} Safari/537.36", scriptc_host::core::page::os_token())
}

fn user_agent_fallback() -> String {
    locked(&UA_FALLBACK).clone().unwrap_or_else(|| locked(&UA_DEFAULT).clone())
}

/// The page's user agent (its navigator's, and the HTTP client's): the window's own, else the fallback.
fn page_user_agent() -> String {
    locked(&UA_PAGE).clone().unwrap_or_else(user_agent_fallback)
}

fn ready() {
    let waiting = with_app(|a| {
        a.ready = true;
        std::mem::take(&mut a.when_ready)
    });
    let app = app_obj();
    emit(&app, "will-finish-launching", &[]);
    emit(&app, "ready", &[plain(&[]), plain(&[])]);
    for p in waiting {
        resolve(p, &Value::Undefined);
    }
    // Electron's menu bar, unless the app set its own (or none).
    menu::default_menu();
}

fn quit(code: i32) -> ! {
    let app = app_obj();
    with_app(|a| a.quitting = true);
    emit(&app, "before-quit", &[plain(&[])]);
    let open: Vec<u32> = with_app(|a| a.windows.iter().filter(|w| !w.destroyed).map(|w| w.id).collect());
    for id in open {
        window_closed(id);
    }
    emit(&app, "will-quit", &[plain(&[])]);
    emit(&app, "quit", &[plain(&[]), Value::Number(code as f64)]);
    let p = named_obj("process", || Kind::Process);
    emit(&p, "exit", &[Value::Number(code as f64)]);
    exit_now(code)
}

// ---- windows -------------------------------------------------------------------------------------------------------

fn window_of(win: u32) -> Option<(u64, u64)> {
    with_app(|a| a.windows.iter().find(|w| w.id == win).map(|w| (w.win, w.contents)))
}

/// Whether the window's page is held to what a browser lets it read of other origins (asked on every thread).
static WEB_SECURITY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(true);

/// The window whose page loads says so (webPreferences.webSecurity).
fn hold_to_web_security(win: u32) {
    let on = with_app(|a| a.windows.iter().find(|w| w.id == win).is_none_or(|w| w.web_security));
    WEB_SECURITY.store(on, std::sync::atomic::Ordering::Relaxed);
}

fn new_window(args: &[Value]) -> Result<Value, String> {
    let o = arg(args, 0);
    let prefs = member(&o, "webPreferences");
    let preload = match member(&prefs, "preload") {
        Value::Undefined | Value::Null => None,
        v => Some(to_path(&v)),
    };
    let show = !matches!(member(&o, "show"), Value::Bool(false));
    let id = with_app(|a| a.windows.len() as u32 + 1);
    let Value::Object(win) = make(Kind::Window(id), true) else { return Err("a window object".into()) };
    let Value::Object(contents) = make(Kind::WebContents(id), true) else { return Err("a webContents object".into()) };
    let title = match member(&o, "title") {
        Value::Str(s) => s,
        _ => String::new(),
    };
    with_app(|a| {
        a.windows.push(WinState {
            id,
            win,
            contents,
            show,
            width: number_or(&member(&o, "width"), 800.0),
            height: number_or(&member(&o, "height"), 600.0),
            title,
            preload,
            web_security: !matches!(member(&prefs, "webSecurity"), Value::Bool(false)),
            url: String::new(),
            destroyed: false,
            close_emitted: false,
            hidden: false,
            loading: None,
            open_handler: None,
        })
    });
    Ok(Value::Object(win))
}

/// Opens the host's window for the page (once per process: the host has one).
fn open_window(width: f64, height: f64) {
    // SAFETY: set on the main thread before the window and the document are made; the host reads it once.
    unsafe { std::env::set_var("SCRIPTC_HOST_WINDOW", format!("{}x{}", width.round() as i64, height.round() as i64)) };
    scriptc_host::core::window::ensure();
}

/// A file the main process names beside itself (`join(dirname(fileURLToPath(import.meta.url)), "../renderer/index.html")`,
/// or from `__dirname`): its module is named by its source, so the path is taken from the main layer's output when no file
/// is at the one written.
fn beside_main(root: &str, abs: String) -> String {
    if std::path::Path::new(&abs).is_file() {
        return abs;
    }
    let (source, output) = with_app(|a| (a.main_source.clone(), a.main.clone()));
    if source.is_empty() {
        return abs;
    }
    let there = normalize(&format!("{root}/{}/{}", dirname(&output), relative(&dirname(&source), &abs)));
    if there.starts_with(&format!("{root}/")) && std::path::Path::new(&there).is_file() { there } else { abs }
}

fn load_file(win: u32, file: &str) -> Result<Value, String> {
    scriptc_host::core::page::privilege_file_pages();
    keep_data_dir();
    let root = root();
    let abs = if file.starts_with('/') { normalize(file) } else { normalize(&format!("{root}/{file}")) };
    let abs = beside_main(&root, abs);
    let rel = abs.strip_prefix(&format!("{root}/")).map(str::to_string).unwrap_or_else(|| abs.clone());
    let p = promise();
    if let Some(other) = with_app(|a| a.page.clone()).filter(|page| *page != abs) {
        reject(p, &values::new_error("Error", &format!("ERR_FAILED: the native host shows one page per process ({other} is loaded; {abs} is not)")));
        return Ok(Value::Object(p));
    }
    if !std::path::Path::new(&abs).is_file() {
        reject(p, &values::new_error("Error", &format!("ERR_FILE_NOT_FOUND (-6) loading '{}'", file_url(&abs))));
        return Ok(Value::Object(p));
    }
    // SAFETY: on the main thread, before the document is made (it is made on first use, from this file).
    unsafe { std::env::set_var("SCRIPTC_HOST_PAGE", &abs) };
    // The page's URL is its file's (location, the document's base, its relative fetches), as Electron's is.
    if let Ok(u) = scriptc_host::core::url::Url::from_file_path(&abs) {
        scriptc_host::core::modules::set_page(u);
    }
    // A document the main process made before this (its code reached for `window` at start) takes this page's tree.
    scriptc_host::core::dom::page_named();
    let preload = with_app(|a| a.windows.iter().find(|w| w.id == win).and_then(|w| w.preload.clone()));
    hold_to_web_security(win);
    let mut steps = VecDeque::new();
    if let Some(pre) = preload {
        match find_layer("preload", &pre) {
            Some(i) => steps.push_back(i),
            None => eprintln!("scriptw-electron: no compiled preload for {pre}; the page loads without it"),
        }
    }
    let scripts: Vec<usize> = with_app(|a| a.layers.iter().enumerate().filter(|(_, l)| l.kind == "renderer" && l.page == rel).map(|(i, _)| i).collect());
    steps.extend(scripts);
    let show = with_app(|a| {
        a.page = Some(abs.clone());
        let w = a.windows.iter_mut().find(|w| w.id == win)?;
        w.url = file_url(&abs);
        w.loading = Some((p, steps));
        Some((w.show, w.width, w.height))
    });
    if let Some((true, width, height)) = show {
        open_window(width, height);
    }
    queue(Task::NextLayer(win));
    Ok(Value::Object(p))
}

/// `loadURL` of a URL whose scheme the app serves (protocol.handle): the handler is asked for the page (a GET), and its
/// HTML is the window's document, at that URL. The preload runs, then the page's compiled scripts: each renderer layer
/// registered for a URL the loaded one starts with, for the page at the URL's path (`egen://app/out/renderer/index.html`
/// is out/renderer/index.html), or whose output is a script the page names (resolved against the URL, by its path).
/// The document's own loads of the scheme (stylesheets, images) go to the handler too.
fn load_url(win: u32, url: &str) -> Result<Value, String> {
    keep_data_dir();
    let p = promise();
    let fail = |code: &str, why: &str| {
        reject(p, &values::new_error("Error", &format!("{code} loading '{url}': {why}")));
        Ok(Value::Object(p))
    };
    let Ok(u) = scriptc_host::core::url::Url::parse(url) else { return fail("ERR_INVALID_URL (-300)", "not a URL") };
    let scheme = u.scheme().to_ascii_lowercase();
    let Some(handler) = with_app(|a| a.protocols.get(&scheme).cloned()) else {
        return fail("ERR_ABORTED (-3)", "the native host shows the app's own files and the pages its protocol handlers serve; no handler serves this scheme");
    };
    if let Some(other) = with_app(|a| a.page.clone()).filter(|page| page != url) {
        return fail("ERR_FAILED (-2)", &format!("the native host shows one page per process ({other} is loaded)"));
    }
    let show = with_app(|a| {
        a.page = Some(url.to_string());
        let w = a.windows.iter_mut().find(|w| w.id == win)?;
        w.url = url.to_string();
        w.loading = Some((p, VecDeque::new()));
        Some(())
    });
    if show.is_none() {
        return fail("ERR_FAILED (-2)", "the window is gone");
    }
    // Before the document is made: its base, location and the page's relative fetches are this URL.
    scriptc_host::core::modules::set_page(u);
    values::retain_value(&handler);
    let url = url.to_string();
    queue(Task::Later("loading a page", Box::new(move || {
        let request = objects::new_request(scriptc_host::core::modules::FetchRequest::new(url.clone(), "GET".into(), Vec::new(), None));
        match values::call_value(&handler, None, std::slice::from_ref(&request)) {
            Ok(v) => follow(&v, Pending::Page { win, url }),
            Err(e) => finish(Pending::Page { win, url }, true, &failure_value(&e)),
        }
        // The request's own count drops when this turn ends, as every fresh object's does.
        values::release_value(handler);
    })));
    Ok(Value::Object(p))
}

/// The paths of the scripts a page names (`<script src>`), resolved against its URL, without the leading slash.
fn script_paths(html: &str, base: &str) -> Vec<String> {
    let Ok(base) = scriptc_host::core::url::Url::parse(base) else { return Vec::new() };
    let lower = html.to_ascii_lowercase();
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(i) = lower[at..].find("<script") {
        let start = at + i;
        let end = lower[start..].find('>').map_or(lower.len(), |e| start + e);
        let tag = &html[start..end];
        let tag_lower = &lower[start..end];
        if let Some(k) = tag_lower.find("src=") {
            let rest = &tag[k + 4..];
            let value = match rest.chars().next() {
                Some(q @ ('"' | '\'')) => rest[1..].split(q).next().unwrap_or(""),
                _ => rest.split(|c: char| c.is_whitespace() || c == '>').next().unwrap_or(""),
            };
            if let Ok(src) = base.join(value) {
                let path = scriptc_host::core::modules::percent_decode(src.path()).unwrap_or_else(|| src.path().to_string());
                out.push(path.trim_start_matches('/').to_string());
            }
        }
        at = end;
    }
    out
}

/// The handler answered the page: it becomes the window's document, and its layers run.
fn page_arrived(win: u32, url: &str, html: String) {
    let scripts = script_paths(&html, url);
    // The page's own path (a handler serving the app's files at their paths): a page registered by its output path.
    let path = scriptc_host::core::url::Url::parse(url).ok().map(|u| scriptc_host::core::modules::percent_decode(u.path()).unwrap_or_else(|| u.path().to_string()).trim_start_matches('/').to_string()).unwrap_or_default();
    scriptc_host::core::dom::set_page_source(html);
    // A document the main process made before this (its code reached for `window` at start) takes this page's tree.
    scriptc_host::core::dom::page_named();
    let preload = with_app(|a| a.windows.iter().find(|w| w.id == win).and_then(|w| w.preload.clone()));
    hold_to_web_security(win);
    let mut steps = VecDeque::new();
    if let Some(pre) = preload {
        match find_layer("preload", &pre) {
            Some(i) => steps.push_back(i),
            None => eprintln!("scriptw-electron: no compiled preload for {pre}; the page loads without it"),
        }
    }
    let compiled: Vec<usize> = with_app(|a| {
        a.layers.iter().enumerate()
            .filter(|(_, l)| l.kind == "renderer" && ((is_url(&l.page) && url.starts_with(&l.page)) || (!l.page.is_empty() && l.page == path) || scripts.iter().any(|s| *s == l.output)))
            .map(|(i, _)| i)
            .collect()
    });
    if compiled.is_empty() {
        eprintln!("scriptw-electron: no compiled renderer for {url} (a renderer layer's page names the URL, or its output is a script the page names); the page shows without its scripts");
    }
    steps.extend(compiled);
    let show = with_app(|a| {
        let w = a.windows.iter_mut().find(|w| w.id == win)?;
        if let Some((_, pending)) = w.loading.as_mut() {
            *pending = steps;
        }
        Some((w.show, w.width, w.height))
    });
    if let Some((true, width, height)) = show {
        open_window(width, height);
    }
    queue(Task::NextLayer(win));
}

/// The page could not be loaded: loadURL rejects, and the contents hear `did-fail-load`.
fn page_failed(win: u32, url: &str, code: i32, name: &str, why: &str) {
    eprintln!("scriptw-electron: loading {url}: {why}");
    let done = with_app(|a| {
        a.page = None;
        a.windows.iter_mut().find(|w| w.id == win).and_then(|w| w.loading.take())
    });
    if let Some((_, c)) = window_of(win)
        && let Some(wc) = objects::layer_object_id(c).and_then(obj)
    {
        emit(&wc, "did-fail-load", &[plain(&[]), Value::Number(code as f64), str_value(name), str_value(url)]);
    }
    if let Some((p, _)) = done {
        reject(p, &values::new_error("Error", &format!("{name} ({code}) loading '{url}': {why}")));
    }
}

/// Runs the load's next layer (the preload, then the page's scripts), or ends the load. The page's scripts and its
/// `load` wait for the stylesheets its head links, as a browser's module scripts wait for its parser-inserted ones (the
/// preload does not).
fn next_layer(win: u32) {
    let waits = with_app(|a| {
        let steps = &a.windows.iter().find(|w| w.id == win)?.loading.as_ref()?.1;
        Some(steps.front().is_none_or(|&i| a.layers[i].kind != "preload"))
    });
    if waits == Some(true) && dom::stylesheets_loading() {
        modules::after_stylesheets(Box::new(move || queue(Task::NextLayer(win))));
        return;
    }
    let step = with_app(|a| a.windows.iter_mut().find(|w| w.id == win).and_then(|w| w.loading.as_mut()).map(|(_, steps)| steps.pop_front()));
    match step {
        None => {}
        Some(None) => page_loaded(win),
        Some(Some(i)) => {
            let (load, preload) = with_app(|a| {
                a.page_started = true;
                (a.layers[i].load.clone(), a.layers[i].kind == "preload")
            });
            let ran = call_reported(&load, None, &[], "a page script");
            // The preload has run and the page's own scripts are next: Electron's `process` emits `loaded` here, which
            // a preload may wait for to expose its API (todometer's `process.once("loaded", () =>
            // contextBridge.exposeInMainWorld(...))`; without it the page found no API and kept nothing).
            if preload {
                emit(&named_obj("process", || Kind::Process), "loaded", &[]);
            }
            match ran {
                Some(v @ Value::Object(_)) => follow(&v, Pending::Layer(win)),
                _ => queue(Task::NextLayer(win)),
            }
        }
    }
}

fn page_loaded(win: u32) {
    let done = with_app(|a| a.windows.iter_mut().find(|w| w.id == win).and_then(|w| w.loading.take()));
    let Some((p, _)) = done else { return };
    with_app(|a| a.page_started = true);
    dom::fire_window_event("DOMContentLoaded");
    dom::fire_window_event("load");
    if let Some((w, c)) = window_of(win) {
        let wc = objects::layer_object_id(c).and_then(obj);
        let wo = objects::layer_object_id(w).and_then(obj);
        if let Some(wc) = &wc {
            emit(wc, "dom-ready", &[plain(&[])]);
            emit(wc, "did-finish-load", &[plain(&[])]);
            emit(wc, "did-stop-loading", &[plain(&[])]);
        }
        if let Some(wo) = &wo {
            emit(wo, "ready-to-show", &[plain(&[])]);
        }
    }
    resolve(p, &Value::Undefined);
}

/// A window closes: `close`, then `closed`; the app hears of its last window.
fn window_closed(win: u32) {
    let was_open = with_app(|a| a.windows.iter_mut().find(|w| w.id == win).map(|w| !std::mem::replace(&mut w.destroyed, true))).unwrap_or(false);
    if !was_open {
        return;
    }
    let emitted = with_app(|a| a.windows.iter().find(|w| w.id == win).is_some_and(|w| w.close_emitted));
    if let Some((w, _)) = window_of(win)
        && let Some(o) = objects::layer_object_id(w).and_then(obj)
    {
        // Closing for good (the app quits, or the close was agreed): a listener's preventDefault() changes nothing now.
        if !emitted {
            emit(&o, "close", &[close_event().0]);
        }
        emit(&o, "closed", &[]);
    }
}

/// Electron's `close` event: `preventDefault()` keeps the window open; the flag says whether a listener called it.
fn close_event() -> (Value, Rc<Cell<bool>>) {
    let prevented = Rc::new(Cell::new(false));
    let event = plain(&[("defaultPrevented", Value::Bool(false))]);
    let flag = prevented.clone();
    // The event is the call's receiver (`event.preventDefault()`): it says so on itself (`defaultPrevented`).
    let prevent = func(move |this, _| {
        flag.set(true);
        if let Some(r) = this {
            let _ = objects::set(r, "defaultPrevented", Value::Bool(true));
        }
        Ok(Value::Undefined)
    });
    if let Value::Object(r) = &event {
        let _ = objects::set(*r, "preventDefault", prevent);
    }
    (event, prevented)
}

/// A close of window `win` asked for (its close button, Command-W, `win.close()`, the page's `window.close()`): its
/// `close` listeners hear it first, and one that calls `preventDefault()` keeps it open, as in Electron (todometer hides
/// its window instead). True when it closes.
fn close_asked(win: u32) -> bool {
    let Some(o) = window_of(win).and_then(|(w, _)| objects::layer_object_id(w)).and_then(obj) else { return true };
    if with_app(|a| a.windows.iter().find(|w| w.id == win).is_none_or(|w| w.destroyed || w.close_emitted)) {
        return true;
    }
    let (event, prevented) = close_event();
    emit(&o, "close", &[event]);
    let closes = !prevented.get();
    if closes {
        with_app(|a| {
            if let Some(w) = a.windows.iter_mut().find(|w| w.id == win) {
                w.close_emitted = true;
            }
        });
    }
    closes
}

fn after_last_window() {
    if with_app(|a| a.quitting || a.windows.iter().any(|w| !w.destroyed)) {
        return;
    }
    let app = app_obj();
    if listener_count(&app, "window-all-closed") > 0 {
        emit(&app, "window-all-closed", &[]);
    } else {
        quit(0);
    }
}

fn window_call(o: &Obj, win: u32, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "loadFile" => load_file(win, &to_path(&arg(args, 0))),
        "loadURL" => {
            let url = text(args, 0);
            if url.starts_with("file:") { load_file(win, &to_path(&Value::Str(url))) } else { load_url(win, &url) }
        }
        "show" | "showInactive" => {
            let size = with_app(|a| {
                let w = a.windows.iter_mut().find(|w| w.id == win)?;
                let first = !std::mem::replace(&mut w.show, true);
                (first && a.page.is_some()).then_some((w.width, w.height))
            });
            if let Some((width, height)) = size {
                open_window(width, height);
            }
            // A window the program hid comes back.
            let was_hidden = with_app(|a| a.windows.iter_mut().find(|w| w.id == win).is_some_and(|w| std::mem::replace(&mut w.hidden, false)));
            if was_hidden {
                scriptc_host::core::window::show();
            }
            emit(o, "show", &[]);
            Ok(Value::Undefined)
        }
        // hide(): out of sight, still open (a Dock click, app `activate`, is how todometer brings it back).
        "hide" => {
            let shown = with_app(|a| a.windows.iter_mut().find(|w| w.id == win).is_some_and(|w| w.show && !std::mem::replace(&mut w.hidden, true)));
            if shown {
                scriptc_host::core::window::hide();
                emit(o, "hide", &[]);
            }
            Ok(Value::Undefined)
        }
        // close(): its `close` listeners first (one may keep it); destroy(): no `close`, only `closed`.
        "close" | "destroy" => {
            if name == "close" && !close_asked(win) {
                return Some(Ok(Value::Undefined));
            }
            if name == "destroy" {
                with_app(|a| {
                    if let Some(w) = a.windows.iter_mut().find(|w| w.id == win) {
                        w.close_emitted = true;
                    }
                });
            }
            if scriptc_host::core::window::is_open() {
                scriptc_host::core::window::close_now();
            } else {
                window_closed(win);
                after_last_window();
            }
            Ok(Value::Undefined)
        }
        "isDestroyed" => Ok(Value::Bool(with_app(|a| a.windows.iter().any(|w| w.id == win && w.destroyed)))),
        "isVisible" | "isFocused" => Ok(Value::Bool(
            scriptc_host::core::window::is_open() && !with_app(|a| a.windows.iter().any(|w| w.id == win && w.hidden)),
        )),
        // minimize, maximize and setFullScreen change nothing here (below), so the window is never in those states.
        "isMinimized" | "isMaximized" | "isFullScreen" => Ok(Value::Bool(false)),
        // The window's page, as its web contents reloads it.
        "reload" | "reloadIgnoringCache" => {
            return window_of(win).and_then(|(_, c)| obj(c)).and_then(|contents| contents_call(&contents, win, name, args));
        }
        "getTitle" => Ok(str_value(with_app(|a| a.windows.iter().find(|w| w.id == win).map(|w| w.title.clone())).filter(|t| !t.is_empty()).or_else(dom::page_title).unwrap_or_default())),
        "setTitle" => {
            let t = text(args, 0);
            with_app(|a| {
                if let Some(w) = a.windows.iter_mut().find(|w| w.id == win) {
                    w.title = t;
                }
            });
            note("BrowserWindow.setTitle() on an open window");
            Ok(Value::Undefined)
        }
        "getSize" | "getContentSize" => {
            let (w, h) = with_app(|a| a.windows.iter().find(|w| w.id == win).map(|w| (w.width, w.height))).unwrap_or((0.0, 0.0));
            Ok(array(&[Value::Number(w), Value::Number(h)]))
        }
        "getBounds" | "getContentBounds" => {
            let (w, h) = with_app(|a| a.windows.iter().find(|w| w.id == win).map(|w| (w.width, w.height))).unwrap_or((0.0, 0.0));
            Ok(plain(&[("x", Value::Number(0.0)), ("y", Value::Number(0.0)), ("width", Value::Number(w)), ("height", Value::Number(h))]))
        }
        "focus" | "blur" | "center" | "setMenu" | "removeMenu" | "setMenuBarVisibility" | "setAutoHideMenuBar" => Ok(Value::Undefined),
        "minimize" | "maximize" | "unmaximize" | "restore" | "setSize" | "setBounds" | "setPosition" | "setFullScreen" | "setAlwaysOnTop" | "setResizable" | "setIcon" | "setProgressBar" => {
            note(&format!("BrowserWindow.{name}()"));
            Ok(Value::Undefined)
        }
        _ => return emitter_call(o, name, args),
    })
}

fn contents_call(o: &Obj, win: u32, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "send" => {
            queue(Task::ToRenderer { channel: text(args, 0), args: kept(args.get(1..).unwrap_or(&[])) });
            Ok(Value::Undefined)
        }
        "executeJavaScript" => {
            let p = promise();
            queue(Task::Exec { code: text(args, 0), promise: p });
            Ok(Value::Object(p))
        }
        "getURL" => Ok(str_value(with_app(|a| a.windows.iter().find(|w| w.id == win).map(|w| w.url.clone())).unwrap_or_default())),
        "getTitle" => Ok(str_value(dom::page_title().unwrap_or_default())),
        "isLoading" => Ok(Value::Bool(with_app(|a| a.windows.iter().any(|w| w.id == win && w.loading.is_some())))),
        "isDestroyed" => Ok(Value::Bool(with_app(|a| a.windows.iter().any(|w| w.id == win && w.destroyed)))),
        "isDevToolsOpened" => Ok(Value::Bool(false)),
        "setZoomLevel" => {
            menu::set_zoom_level(number_or(&arg(args, 0), 0.0));
            Ok(Value::Undefined)
        }
        "getZoomLevel" => Ok(Value::Number(menu::zoom_level())),
        "setZoomFactor" => {
            let f = number_or(&arg(args, 0), 1.0);
            if f > 0.0 {
                menu::set_zoom_level(f.ln() / 1.2f64.ln());
            }
            Ok(Value::Undefined)
        }
        "getZoomFactor" => Ok(Value::Number(1.2f64.powf(menu::zoom_level()))),
        // A reload does nothing, and says nothing: a compiled page cannot run its modules a second time, so the page
        // keeps its state (a known gap, docs/electron-native.md). An app reloads on its own (todometer after the Mac
        // wakes), where a note would only be noise.
        "reload" | "reloadIgnoringCache" => Ok(Value::Undefined),
        "openDevTools" | "closeDevTools" | "toggleDevTools" | "insertCSS" | "print" | "capturePage" | "executeJavaScriptInIsolatedWorld" => {
            note(&format!("webContents.{name}()"));
            Ok(Value::Undefined)
        }
        "setWindowOpenHandler" => {
            let f = arg(args, 0);
            let f = if matches!(f, Value::Undefined | Value::Null) { None } else { Some(f) };
            if let Some(f) = &f {
                values::retain_value(f);
            }
            let old = with_app(|a| a.windows.iter_mut().find(|w| w.id == win).and_then(|w| std::mem::replace(&mut w.open_handler, f)));
            if let Some(old) = old {
                values::release_value(old);
            }
            Ok(Value::Undefined)
        }
        "setUserAgent" => {
            *locked(&UA_PAGE) = Some(text(args, 0));
            Ok(Value::Undefined)
        }
        "getUserAgent" => Ok(str_value(page_user_agent())),
        "setAudioMuted" => Ok(Value::Undefined),
        _ => return emitter_call(o, name, args),
    })
}

/// `executeJavaScript`'s code, without a JavaScript engine: a call of a page function with JSON arguments
/// (`window.smoke()`, `api.run(1, "a")`) or a property path's value (`document.title`).
fn exec(code: &str) -> Result<Value, String> {
    let c = code.trim().trim_end_matches(';').trim();
    let (path, call_args) = match c.find('(') {
        Some(open) if c.ends_with(')') => {
            let inner = c[open + 1..c.len() - 1].trim();
            let parsed = if inner.is_empty() {
                Vec::new()
            } else {
                let list = values::json_parse(&[Value::Str(format!("[{inner}]"))]).map_err(|_| unsupported(code))?;
                let Value::Object(r) = list else { return Err(unsupported(code)) };
                let n = number_or(&objects::get(r, "length")?, 0.0) as usize;
                (0..n).map(|i| objects::get(r, &i.to_string())).collect::<Result<Vec<_>, _>>()?
            };
            (c[..open].trim(), Some(parsed))
        }
        _ => (c, None),
    };
    let segs: Vec<&str> = path.split('.').map(str::trim).collect();
    if segs.is_empty() || segs.iter().any(|s| s.is_empty() || !s.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '$')) {
        return Err(unsupported(code));
    }
    let start = if matches!(segs[0], "window" | "globalThis" | "self") && segs.len() > 1 { 1 } else { 0 };
    let mut this: Option<u64> = None;
    let mut v = if start == 1 { objects::global("window")? } else { objects::global(segs[0])? };
    for s in &segs[1..] {
        let Value::Object(r) = v else { return Err(error(&format!("Cannot read properties of {} (reading '{s}')", objects::to_display(&v)))) };
        this = Some(r);
        v = objects::get(r, s)?;
    }
    match call_args {
        None => Ok(v),
        Some(args) => values::call_value(&v, this, &args),
    }
}

fn unsupported(code: &str) -> String {
    error(&format!(
        "executeJavaScript: the native host runs no JavaScript source; it calls a page function (window.f(<JSON arguments>)) or reads a property path, not: {code}"
    ))
}

// ---- children (utility processes and worker threads) ----------------------------------------------------------------

fn child_obj(id: u32) -> Option<Rc<Obj>> {
    with_app(|a| a.children.iter().find(|c| c.id == id).map(|c| c.obj)).and_then(objects::layer_object_id).and_then(obj)
}

fn start_child(kind: &str, path: &str, electron: bool) -> Result<Value, String> {
    let Some(i) = find_layer(kind, path) else {
        let what = if electron { "utilityProcess.fork" } else { "new Worker" };
        return Err(error(&format!("{what}: '{path}' is not a layer compiled into this executable (the native host runs the app's own layers only)")));
    };
    let id = with_app(|a| {
        a.next_child += 1;
        a.next_child
    });
    let Value::Object(child) = make(Kind::Child(id), true) else { return Err("a child object".into()) };
    let load = with_app(|a| a.layers[i].load.clone());
    let worker = match values::call_value(&load, None, &[Value::Number(id as f64)]) {
        Ok(Value::Object(w)) => w,
        Ok(_) => return Err(error(&format!("the layer {path} did not start"))),
        Err(e) => return Err(if e.is_empty() { e } else { error(&e) }),
    };
    objects::retain(worker);
    with_app(|a| a.children.push(ChildState { id, obj: child, worker, electron, exited: false }));
    objects::retain(child);
    queue(Task::Emit { obj: child, event: if electron { "spawn" } else { "online" }.into(), args: Vec::new() });
    Ok(Value::Object(child))
}

/// Ends a child: its thread terminated, `exit` emitted with `code`.
fn end_child(id: u32, code: f64) -> bool {
    let ended = with_app(|a| {
        let c = a.children.iter_mut().find(|c| c.id == id)?;
        (!std::mem::replace(&mut c.exited, true)).then_some((c.worker, c.obj))
    });
    let Some((worker, child)) = ended else { return false };
    let _ = objects::call_method(worker, "terminate", &[]);
    objects::release(worker);
    objects::retain(child);
    queue(Task::Emit { obj: child, event: "exit".into(), args: vec![Value::Number(code)] });
    true
}

fn child_call(o: &Obj, id: u32, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let state = with_app(|a| a.children.iter().find(|c| c.id == id).map(|c| (c.worker, c.electron, c.exited)));
    let (worker, electron, exited) = state?;
    Some(match name {
        "postMessage" => {
            if !exited {
                let _ = objects::call_method(worker, "postMessage", &[arg(args, 0)]);
            }
            Ok(Value::Undefined)
        }
        "kill" => Ok(Value::Bool(end_child(id, 0.0))),
        "terminate" => {
            let p = promise();
            end_child(id, 1.0);
            resolve(p, &Value::Number(1.0));
            Ok(Value::Object(p))
        }
        "ref" | "unref" => Ok(Value::Object(o.r)),
        _ if !electron && name == "getHeapSnapshot" => {
            note("Worker.getHeapSnapshot()");
            Ok(Value::Undefined)
        }
        _ => return emitter_call(o, name, args),
    })
}

fn port_call(o: &Obj, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "postMessage" => workers::scope_call("postMessage", &[arg(args, 0)]),
        "close" => workers::scope_call("close", &[]),
        "start" | "ref" | "unref" => Ok(Value::Undefined),
        _ => return emitter_call(o, name, args),
    })
}

// ---- IPC ----------------------------------------------------------------------------------------------------------

fn ipc_event(window: u32) -> Value {
    let sender = window_of(window).map(|(_, c)| Value::Object(c)).unwrap_or(Value::Null);
    plain(&[("sender", sender), ("senderFrame", sender_frame(window)), ("frameId", Value::Number(1.0)), ("processId", Value::Number(std::process::id() as f64))])
}

/// The frame a message came from (Electron's `WebFrameMain`, as a plain record): the window's one top frame, at its
/// page's URL.
fn sender_frame(window: u32) -> Value {
    let Some(url) = with_app(|a| a.windows.iter().find(|w| w.id == window).map(|w| w.url.clone())) else { return Value::Null };
    let origin = scriptc_host::core::url::Url::parse(&url).map_or_else(|_| String::new(), |u| scriptc_host::core::page::location_origin(&u));
    let pid = Value::Number(std::process::id() as f64);
    plain(&[
        ("url", str_value(url)),
        ("origin", str_value(origin)),
        ("name", str_value("")),
        ("parent", Value::Null),
        ("frameTreeNodeId", Value::Number(1.0)),
        ("processId", pid.clone()),
        ("osProcessId", pid),
        ("routingId", Value::Number(1.0)),
        ("visibilityState", str_value("visible")),
        ("detached", Value::Bool(false)),
    ])
}

fn invoke(window: u32, channel: String, args: Vec<Value>, promise: u64) {
    let handler = with_app(|a| {
        let (h, once) = a.handlers.get(&channel).cloned()?;
        if once {
            a.handlers.remove(&channel);
        }
        Some((h, once))
    });
    let Some((h, once)) = handler else {
        reject(promise, &values::new_error("Error", &format!("Error invoking remote method '{channel}': Error: No handler registered for '{channel}'")));
        let_go(args);
        return;
    };
    let mut call_args = vec![ipc_event(window)];
    call_args.extend(args.iter().cloned());
    let r = values::call_value(&h, None, &call_args);
    let_go(args);
    if once {
        values::release_value(h);
    }
    match r {
        Ok(v) => follow(&v, Pending::Invoke { channel, promise }),
        Err(e) => {
            let v = failure_value(&e);
            reject(promise, &values::new_error("Error", &format!("Error invoking remote method '{channel}': {}", error_text(&v))));
        }
    }
}

fn ipc_main_call(o: &Obj, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "handle" | "handleOnce" => {
            let channel = text(args, 0);
            if with_app(|a| a.handlers.contains_key(&channel)) {
                return Some(Err(error(&format!("Attempted to register a second handler for '{channel}'"))));
            }
            let f = arg(args, 1);
            values::retain_value(&f);
            with_app(|a| a.handlers.insert(channel, (f, name == "handleOnce")));
            Ok(Value::Undefined)
        }
        "removeHandler" => {
            let channel = text(args, 0);
            if let Some((f, _)) = with_app(|a| a.handlers.remove(&channel)) {
                values::release_value(f);
            }
            Ok(Value::Undefined)
        }
        _ => return emitter_call(o, name, args),
    })
}

fn ipc_renderer_call(o: &Obj, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let window = 1;
    Some(match name {
        "invoke" => {
            let p = promise();
            queue(Task::Invoke { window, channel: text(args, 0), args: kept(args.get(1..).unwrap_or(&[])), promise: p });
            Ok(Value::Object(p))
        }
        "send" => {
            queue(Task::ToMain { window, channel: text(args, 0), args: kept(args.get(1..).unwrap_or(&[])) });
            Ok(Value::Undefined)
        }
        "sendSync" => {
            let ev = ipc_event(window);
            let mut call_args = vec![ev.clone()];
            call_args.extend(args.get(1..).unwrap_or(&[]).iter().cloned());
            emit(&named_obj("ipcMain", || Kind::IpcMain), &text(args, 0), &call_args);
            Ok(member(&ev, "returnValue"))
        }
        "postMessage" | "sendToHost" => {
            note(&format!("ipcRenderer.{name}()"));
            Ok(Value::Undefined)
        }
        _ => return emitter_call(o, name, args),
    })
}

// ---- protocol -------------------------------------------------------------------------------------------------------

fn protocol_call(name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let scheme = text(args, 0).to_ascii_lowercase();
    Some(match name {
        // A standard scheme's pages have an origin (`scheme://host`); the other privileges are every scheme's here.
        "registerSchemesAsPrivileged" => {
            if with_app(|a| a.ready) {
                return Some(Err(error("protocol.registerSchemesAsPrivileged should be called before app is ready")));
            }
            let schemes = arg(args, 0);
            let count = number_or(&member(&schemes, "length"), 0.0) as usize;
            for i in 0..count {
                let scheme = member(&schemes, &i.to_string());
                if flag(&member(&scheme, "privileges"), "standard") {
                    scriptc_host::core::page::register_standard_scheme(&field(&scheme, "scheme").to_ascii_lowercase());
                }
            }
            Ok(Value::Undefined)
        }
        // Electron's: one handler per scheme, set after the app is ready; a second is an error.
        "handle" => {
            if with_app(|a| a.protocols.contains_key(&scheme)) {
                return Some(Err(error(&format!("Failed to register protocol: {scheme}"))));
            }
            let f = arg(args, 1);
            values::retain_value(&f);
            with_app(|a| a.protocols.insert(scheme, f));
            Ok(Value::Undefined)
        }
        "unhandle" => {
            if let Some(f) = with_app(|a| a.protocols.remove(&scheme)) {
                values::release_value(f);
            }
            Ok(Value::Undefined)
        }
        "isProtocolHandled" => Ok(Value::Bool(with_app(|a| a.protocols.contains_key(&scheme)))),
        // The deprecated register*/intercept* family answers with a request object and a callback, not a Response.
        "isProtocolRegistered" | "isProtocolIntercepted" => Ok(Value::Bool(false)),
        other => {
            note(&format!("protocol.{other}() (protocol.handle is served)"));
            Ok(Value::Bool(false))
        }
    })
}

// ---- window.open ----------------------------------------------------------------------------------------------------

/// The page's `window.open(url, target, features)`, and a click on a link whose target is a new window (the host's
/// `<a target="_blank">`): the window's open handler (`setWindowOpenHandler`) hears of it with Electron's details. A
/// window Electron would open (no handler, or the handler's `{ action: "allow" }`) at a web address opens in the
/// default browser instead, as `shell.openExternal` opens one, since the host shows one page ([`open_outside`]). The
/// page gets null either way, as from a blocked popup.
fn window_open(args: &[Value]) -> Value {
    let page = with_app(|a| a.windows.iter().find(|w| !w.url.is_empty()).map(|w| (w.id, w.url.clone())));
    let (win, page_url) = page.unwrap_or((1, String::new()));
    let raw = text(args, 0);
    let url = scriptc_host::core::url::Url::parse(&page_url).ok().and_then(|base| base.join(&raw).ok()).map(|u| u.to_string()).unwrap_or(raw);
    // A `_blank` window has no name: Electron's handler hears of `frameName: ""` (a named target keeps its name).
    let frame_name = Some(text(args, 1)).filter(|t| !t.eq_ignore_ascii_case("_blank")).unwrap_or_default();
    let features = text(args, 2);
    let handler = with_app(|a| a.windows.iter().find(|w| w.id == win).and_then(|w| w.open_handler.clone()));
    let Some(handler) = handler else {
        open_outside(&url, "window.open() with no setWindowOpenHandler (a second window)");
        return Value::Null;
    };
    let details = plain(&[
        ("url", str_value(url.clone())),
        ("frameName", str_value(frame_name)),
        ("features", str_value(features.clone())),
        ("disposition", str_value(if features.is_empty() { "foreground-tab" } else { "new-window" })),
        ("referrer", plain(&[("url", str_value(page_url)), ("policy", str_value("strict-origin-when-cross-origin"))])),
    ]);
    if let Some(answer) = call_reported(&handler, None, &[details], "the window open handler")
        && objects::to_display(&member(&answer, "action")) == "allow"
    {
        open_outside(&url, "a window open handler's { action: 'allow' } (one page per process: no window opens)");
    }
    Value::Null
}

/// The second window Electron would open at `url`: a web address (http or https) opens in the default browser, as
/// `shell.openExternal` opens it (a test build's `<PREFIX>SHELL=echo` prints it instead). Anything else (a file, the
/// app's own scheme) would be a second page, which the host does not show: `what` is noted.
fn open_outside(url: &str, what: &str) {
    if !web_address(url) {
        note(what);
        return;
    }
    if !shell_echo("openExternal", url) {
        open_later(url.to_string(), false, |_| {});
    }
}

/// Whether `url` is an http or https URL.
fn web_address(url: &str) -> bool {
    scriptc_host::core::url::Url::parse(url).is_ok_and(|u| matches!(u.scheme(), "http" | "https"))
}

// ---- shell ----------------------------------------------------------------------------------------------------------

/// Whether the program was built for a test run (project-gen's `testHooks`, passed to `configure`): only then are the
/// test variables (`<PREFIX>SHELL`, and `<PREFIX>DIALOG_PATHS` and `DIALOG_BUTTON` in dialogs.rs) honoured, so a
/// shipped build's dialogs and shell cannot be answered or silenced from its environment.
pub(crate) static TEST_HOOKS: AtomicBool = AtomicBool::new(false);

pub(crate) fn test_hooks() -> bool {
    TEST_HOOKS.load(Ordering::Relaxed)
}

/// `<PREFIX>SHELL=echo` in a test build: shell calls print what they would open instead of opening it.
fn shell_echo(what: &str, target: &str) -> bool {
    let echo = test_hooks() && scriptc_host::core::config::var("SHELL").is_ok_and(|v| v == "echo");
    if echo {
        eprintln!("scriptw-electron: shell.{what} {target}");
    }
    echo
}

/// The platform's opener for `target` (`reveal`: its folder, with it selected).
fn opener(target: &str, reveal: bool) -> std::process::Command {
    if cfg!(target_os = "macos") {
        let mut c = std::process::Command::new("open");
        if reveal {
            c.arg("-R");
        }
        c.arg(target);
        c
    } else if cfg!(windows) {
        if reveal {
            let mut c = std::process::Command::new("explorer");
            c.arg(format!("/select,{target}"));
            c
        } else {
            // Not `cmd /C start`: cmd would read `&`, `|` and `^` in a URL as its own syntax. url.dll's handler takes
            // the target as it is and opens it with its registered application, as ShellExecute does.
            let mut c = std::process::Command::new("rundll32");
            c.args(["url.dll,FileProtocolHandler"]).arg(target);
            c
        }
    } else {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(if reveal { dirname(target) } else { target.to_string() });
        c
    }
}

/// Runs the opener on a thread of its own; `then` settles on the loop with its failure, if any. A target that starts
/// with `-` is refused: `open` and `xdg-open` would read it as one of their options.
fn open_later(target: String, reveal: bool, then: impl FnOnce(Option<String>) + Send + 'static) {
    modules::spawn_waiter_then(
        "scriptw-electron-shell",
        Box::new(move || {
            let failure = if target.starts_with('-') {
                Some(format!("Failed to open {target}: not a URL or path"))
            } else {
                match opener(&target, reveal).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status() {
                    Ok(s) if s.success() => None,
                    Ok(s) => Some(format!("Failed to open {target} ({s})")),
                    Err(e) => Some(format!("Failed to open {target}: {e}")),
                }
            };
            Box::new(move || then(failure))
        }),
    );
}

fn shell_call(name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let target = text(args, 0);
    Some(match name {
        // A promise that settles once the platform took the URL.
        "openExternal" => {
            let p = promise();
            if shell_echo(name, &target) {
                resolve(p, &Value::Undefined);
            } else {
                open_later(target, false, move |failure| match failure {
                    None => resolve(p, &Value::Undefined),
                    Some(e) => reject(p, &values::new_error("Error", &e)),
                });
            }
            Ok(Value::Object(p))
        }
        // A promise of "" when opened, else the error's message.
        "openPath" => {
            let p = promise();
            if shell_echo(name, &target) {
                resolve(p, &str_value(""));
            } else {
                open_later(target, false, move |failure| resolve(p, &str_value(failure.unwrap_or_default())));
            }
            Ok(Value::Object(p))
        }
        "showItemInFolder" => {
            if !shell_echo(name, &target) {
                open_later(target, true, |_| {});
            }
            Ok(Value::Undefined)
        }
        "beep" => {
            let mut e = std::io::stderr();
            let _ = e.write_all(b"\x07").and_then(|_| e.flush());
            Ok(Value::Undefined)
        }
        "trashItem" | "writeShortcutLink" | "readShortcutLink" => {
            note(&format!("shell.{name}()"));
            let p = promise();
            reject(p, &values::new_error("Error", &format!("shell.{name} is not served by the native host")));
            Ok(Value::Object(p))
        }
        _ => Err(format!("{name} is not a function")),
    })
}

// ---- dialog ---------------------------------------------------------------------------------------------------------

fn string_list(v: &Value) -> Vec<String> {
    let Value::Object(r) = v else { return Vec::new() };
    if !values::is_array(*r) {
        return Vec::new();
    }
    let n = number_or(&member(v, "length"), 0.0) as usize;
    (0..n).map(|i| objects::to_display(&member(v, &i.to_string()))).collect()
}

fn flag(v: &Value, name: &str) -> bool {
    matches!(member(v, name), Value::Bool(true))
}

fn field(v: &Value, name: &str) -> String {
    match member(v, name) {
        Value::Undefined | Value::Null => String::new(),
        other => objects::to_display(&other),
    }
}

/// The extensions a dialog's `filters` allow, all of them in one list (the panel shows no filter menu).
fn extensions(o: &Value) -> Vec<String> {
    let filters = member(o, "filters");
    let n = number_or(&member(&filters, "length"), 0.0) as usize;
    (0..n).flat_map(|i| string_list(&member(&member(&filters, &i.to_string()), "extensions"))).collect()
}

fn index(v: &Value) -> Option<usize> {
    match v {
        Value::Number(n) if *n >= 0.0 => Some(*n as usize),
        _ => None,
    }
}

fn open_options(o: &Value) -> dialogs::OpenOptions {
    let props = string_list(&member(o, "properties"));
    let has = |p: &str| props.iter().any(|x| x == p);
    let dirs = has("openDirectory");
    dialogs::OpenOptions {
        title: field(o, "title"),
        default_path: field(o, "defaultPath"),
        button_label: field(o, "buttonLabel"),
        message: field(o, "message"),
        extensions: extensions(o),
        // Electron's default is a file; openDirectory alone chooses folders only.
        files: has("openFile") || !dirs,
        dirs,
        multi: has("multiSelections"),
        create_dirs: has("createDirectory"),
        hidden: has("showHiddenFiles"),
        packages_as_dirs: has("treatPackageAsDirectory"),
    }
}

fn save_options(o: &Value) -> dialogs::SaveOptions {
    let props = string_list(&member(o, "properties"));
    dialogs::SaveOptions {
        title: field(o, "title"),
        default_path: field(o, "defaultPath"),
        button_label: field(o, "buttonLabel"),
        message: field(o, "message"),
        name_label: field(o, "nameFieldLabel"),
        extensions: extensions(o),
        hidden: props.iter().any(|p| p == "showHiddenFiles"),
    }
}

fn message_options(o: &Value) -> dialogs::MessageOptions {
    let label = field(o, "checkboxLabel");
    dialogs::MessageOptions {
        kind: field(o, "type"),
        title: field(o, "title"),
        message: field(o, "message"),
        detail: field(o, "detail"),
        buttons: string_list(&member(o, "buttons")),
        default_id: index(&member(o, "defaultId")),
        cancel_id: index(&member(o, "cancelId")),
        checkbox: (!label.is_empty()).then(|| (label, flag(o, "checkboxChecked"))),
    }
}

fn open_result(chosen: Option<Vec<String>>) -> Value {
    let paths: Vec<Value> = chosen.clone().unwrap_or_default().into_iter().map(Value::Str).collect();
    plain(&[("canceled", Value::Bool(chosen.is_none())), ("filePaths", array(&paths))])
}

fn save_result(chosen: Option<String>) -> Value {
    plain(&[("canceled", Value::Bool(chosen.is_none())), ("filePath", str_value(chosen.unwrap_or_default()))])
}

fn message_result((response, checked): (usize, bool)) -> Value {
    plain(&[("response", Value::Number(response as f64)), ("checkboxChecked", Value::Bool(checked))])
}

/// A dialog's promise, the panel run on a later turn (once this call has returned the promise), on the main thread.
fn dialog_later(what: &'static str, run: impl FnOnce() -> Value + 'static) -> Value {
    let p = promise();
    queue(Task::Later(what, Box::new(move || resolve(p, &run()))));
    Value::Object(p)
}

fn dialog_call(name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    if workers::in_worker() {
        return Some(Err(error(&format!("dialog.{name}() is served on the main process only"))));
    }
    // The parent window, when the first argument is one: the panel is app-modal either way.
    let rest = match args.first().and_then(obj_of) {
        Some(o) if matches!(o.kind, Kind::Window(_)) => args.get(1..).unwrap_or(&[]),
        _ => args,
    };
    let o = arg(rest, 0);
    Some(Ok(match name {
        "showOpenDialog" => {
            let options = open_options(&o);
            dialog_later("dialog.showOpenDialog", move || open_result(dialogs::open(&options)))
        }
        "showOpenDialogSync" => match dialogs::open(&open_options(&o)) {
            Some(paths) => array(&paths.into_iter().map(Value::Str).collect::<Vec<_>>()),
            None => Value::Undefined,
        },
        "showSaveDialog" => {
            let options = save_options(&o);
            dialog_later("dialog.showSaveDialog", move || save_result(dialogs::save(&options)))
        }
        "showSaveDialogSync" => str_value(dialogs::save(&save_options(&o)).unwrap_or_default()),
        "showMessageBox" => {
            let options = message_options(&o);
            dialog_later("dialog.showMessageBox", move || message_result(dialogs::message(&options)))
        }
        "showMessageBoxSync" => Value::Number(dialogs::message(&message_options(&o)).0 as f64),
        "showErrorBox" => {
            dialogs::error_box(&text(args, 0), &text(args, 1));
            Value::Undefined
        }
        "showCertificateTrustDialog" => {
            note("dialog.showCertificateTrustDialog()");
            let p = promise();
            resolve(p, &Value::Undefined);
            Value::Object(p)
        }
        _ => return Some(Err(format!("{name} is not a function"))),
    }))
}

// ---- the loop's tasks -----------------------------------------------------------------------------------------------

fn run(t: Task) {
    if tracing() {
        eprintln!("scriptw-electron: task {}", task_name(&t));
    }
    match t {
        Task::Ready => ready(),
        Task::Invoke { window, channel, args, promise } => invoke(window, channel, args, promise),
        Task::ToMain { window, channel, args } => {
            let mut call_args = vec![ipc_event(window)];
            call_args.extend(args.iter().cloned());
            emit(&named_obj("ipcMain", || Kind::IpcMain), &channel, &call_args);
            let_go(args);
        }
        Task::ToRenderer { channel, args } => {
            let mut call_args = vec![plain(&[("senderId", Value::Number(0.0))])];
            call_args.extend(args.iter().cloned());
            emit(&named_obj("ipcRenderer", || Kind::IpcRenderer), &channel, &call_args);
            let_go(args);
        }
        Task::Exec { code, promise } => match exec(&code) {
            Ok(v) => follow(&v, Pending::Exec(promise)),
            Err(e) => reject(promise, &failure_value(&e)),
        },
        Task::NextLayer(win) => next_layer(win),
        Task::Emit { obj: r, event, args } => {
            if let Some(o) = objects::layer_object_id(r).and_then(obj) {
                emit(&o, &event, &args);
            }
            objects::release(r);
            let_go(args);
        }
        Task::Call { f, args } => {
            // A nextTick callback runs ahead of the promise reactions, as Node's tick queue does: none of its own
            // checkpoint (abi.rs after_callback) moves them in between two of them.
            let _tick = scriptc_host::core::abi::Draining::enter();
            call_reported(&f, None, &args, "process.nextTick callback");
            values::release_value(f);
            let_go(args);
        }
        Task::Scheme { handler, request, promise } => {
            let url = match &request {
                Value::Object(r) => objects::get(*r, "url").map(|v| objects::to_display(&v)).unwrap_or_default(),
                _ => String::new(),
            };
            match values::call_value(&handler, None, std::slice::from_ref(&request)) {
                Ok(v) => follow(&v, Pending::Scheme { url, promise }),
                Err(e) => finish(Pending::Scheme { url, promise }, true, &failure_value(&e)),
            }
            values::release_value(handler);
            values::release_value(request);
        }
        Task::Later(_, work) => work(),
        Task::Quit(code) => quit(code),
    }
}

/// Holds the main loop open until the app quits, as an Electron app runs until `app.quit()`: a waiter that never
/// finishes keeps the host's pool in flight, and the loop sleeps on it (a worker's message and the window wake it).
fn keep_alive() {
    modules::spawn_waiter_then(
        "scriptw-electron-app",
        Box::new(|| loop {
            std::thread::park();
        }),
    );
}

fn kind_name(k: &Kind) -> String {
    match k {
        Kind::Func(_) => "function".into(),
        Kind::Namespace(s) => format!("namespace {s}"),
        Kind::App => "app".into(),
        Kind::IpcMain => "ipcMain".into(),
        Kind::IpcRenderer => "ipcRenderer".into(),
        Kind::ContextBridge => "contextBridge".into(),
        Kind::UtilityProcess => "utilityProcess".into(),
        Kind::Protocol => "protocol".into(),
        Kind::Shell => "shell".into(),
        Kind::Dialog => "dialog".into(),
        Kind::CommandLine => "commandLine".into(),
        Kind::WindowCtor => "BrowserWindow".into(),
        Kind::NodeWorkerCtor => "Worker".into(),
        Kind::MenuCtor => "Menu".into(),
        Kind::Menu(n) => format!("menu {n}"),
        Kind::MenuItemCtor => "MenuItem".into(),
        Kind::Clipboard => "clipboard".into(),
        Kind::PowerMonitor => "powerMonitor".into(),
        Kind::NotificationCtor => "Notification".into(),
        Kind::Notification(n) => format!("notification {n}"),
        Kind::SqliteDatabaseCtor => "DatabaseSync".into(),
        Kind::SqliteDatabase(n) => format!("database {n}"),
        Kind::SqliteStatementCtor => "StatementSync".into(),
        Kind::SqliteStatement(n) => format!("statement {n}"),
        Kind::Window(w) => format!("window {w}"),
        Kind::WebContents(w) => format!("webContents {w}"),
        Kind::Child(c) => format!("child {c}"),
        Kind::Port => "parentPort".into(),
        Kind::Process => "process".into(),
        Kind::Stream(fd) => format!("stream {fd}"),
    }
}

fn task_name(t: &Task) -> String {
    match t {
        Task::Ready => "ready".into(),
        Task::Invoke { channel, .. } => format!("invoke {channel}"),
        Task::ToMain { channel, .. } => format!("send to main {channel}"),
        Task::ToRenderer { channel, .. } => format!("send to page {channel}"),
        Task::Exec { code, .. } => format!("executeJavaScript {code}"),
        Task::NextLayer(w) => format!("next layer of window {w}"),
        Task::Emit { event, .. } => format!("emit {event}"),
        Task::Call { .. } => "callback".into(),
        Task::Scheme { .. } => "protocol handler".into(),
        Task::Later(what, _) => (*what).into(),
        Task::Quit(c) => format!("quit {c}"),
    }
}

// ---- the layer -----------------------------------------------------------------------------------------------------

struct ElectronHost;

impl Layer for ElectronHost {
    fn data_dir(&self) -> Option<PathBuf> {
        DATA_DIR.get().cloned()
    }

    fn config(&self) -> &Config {
        &CONFIG
    }

    fn module_call(&self, module: &str, name: &str, args: &[Value]) -> Option<Result<Value, Failure>> {
        if module != "scriptc:page-import" || name != "import" {
            return None;
        }
        let export = text(args, 1);
        let spec = text(args, 2);
        module_export(&spec, &export).map(Ok)
    }

    fn global(&self, name: &str) -> Option<Value> {
        match name {
            "process" => Some(process()),
            "__wasmgcImportMeta" => Some(import_meta()),
            _ => None,
        }
    }

    fn worker_global(&self, name: &str) -> Option<Value> {
        self.global(name)
    }

    // An Electron page is a browser's: a library tells a worker it was given by `instanceof Worker`.
    fn worker_constructor(&self) -> bool {
        true
    }

    fn global_function(&self, name: &str) -> bool {
        name == "open" && !workers::in_worker()
    }

    fn call_global(&self, name: &str, args: &[Value]) -> Result<Value, String> {
        match name {
            "open" => Ok(window_open(args)),
            _ => Err(format!("{name} is not a function")),
        }
    }

    fn user_agent(&self) -> Option<String> {
        Some(page_user_agent()).filter(|ua| !ua.is_empty())
    }

    fn page_rules(&self) -> Option<bool> {
        Some(WEB_SECURITY.load(std::sync::atomic::Ordering::Relaxed))
    }

    fn net_user_agent(&self) -> String {
        let ua = page_user_agent();
        if ua.is_empty() { format!("{}/{}", CONFIG.product, CONFIG.version) } else { ua }
    }

    fn scheme_fetch(&self, request: &Value) -> Option<Value> {
        let Value::Object(r) = request else { return None };
        let url = objects::get(*r, "url").map(|v| objects::to_display(&v)).ok()?;
        let scheme = url.split_once(':')?.0.to_ascii_lowercase();
        let handler = with_app(|a| a.protocols.get(&scheme).cloned())?;
        let p = promise();
        values::retain_value(&handler);
        queue(Task::Scheme { handler, request: kept(std::slice::from_ref(request)).pop().unwrap_or(Value::Undefined), promise: p });
        Some(Value::Object(p))
    }

    fn object_get(&self, id: u64, name: &str) -> Result<Value, String> {
        let Some(o) = obj(id) else { return Ok(Value::Undefined) };
        if let Some(v) = o.props.borrow().iter().find(|(k, _)| k == name).map(|(_, v)| v.clone()) {
            return Ok(v);
        }
        let v = match &o.kind {
            Kind::Namespace(spec) => module_export(spec, name).unwrap_or(Value::Undefined),
            Kind::App => app_get(name),
            Kind::Process => process_get(name),
            Kind::Window(win) => match name {
                "webContents" => window_of(*win).map(|(_, c)| Value::Object(c)).unwrap_or(Value::Undefined),
                "id" => Value::Number(*win as f64),
                _ => Value::Undefined,
            },
            Kind::WebContents(win) => match name {
                "id" => Value::Number(*win as f64),
                _ => Value::Undefined,
            },
            Kind::Child(id) => match name {
                "pid" => Value::Number(std::process::id() as f64 + *id as f64),
                "threadId" => Value::Number(*id as f64),
                "stdout" | "stderr" => Value::Null,
                _ => Value::Undefined,
            },
            Kind::Stream(fd) => match name {
                "fd" => Value::Number(*fd as f64),
                "isTTY" => Value::Bool(false),
                _ => Value::Undefined,
            },
            Kind::MenuCtor => menu::ctor_get(name),
            Kind::Menu(n) => menu::menu_get(*n, name),
            Kind::PowerMonitor => desktop::power_get(name),
            Kind::NotificationCtor => desktop::notification_ctor_get(name),
            Kind::Notification(n) => desktop::notification_get(*n, name),
            Kind::SqliteDatabase(n) => sqlite::database_get(*n, name),
            Kind::SqliteStatement(n) => sqlite::statement_get(*n, name),
            Kind::WindowCtor => match name {
                "getAllWindows" => func(|_, _| {
                    let all: Vec<Value> = with_app(|a| a.windows.iter().filter(|w| !w.destroyed).map(|w| Value::Object(w.win)).collect());
                    Ok(array(&all))
                }),
                "getFocusedWindow" => func(|_, _| Ok(with_app(|a| a.windows.iter().find(|w| !w.destroyed && w.show).map(|w| Value::Object(w.win))).unwrap_or(Value::Null))),
                "fromWebContents" => func(|_, a| {
                    let c = match arg(a, 0) {
                        Value::Object(r) => r,
                        _ => 0,
                    };
                    Ok(with_app(|app| app.windows.iter().find(|w| w.contents == c).map(|w| Value::Object(w.win))).unwrap_or(Value::Null))
                }),
                "fromId" => func(|_, a| {
                    let id = number_or(&arg(a, 0), 0.0) as u32;
                    Ok(with_app(|app| app.windows.iter().find(|w| w.id == id).map(|w| Value::Object(w.win))).unwrap_or(Value::Null))
                }),
                _ => Value::Undefined,
            },
            _ => Value::Undefined,
        };
        // A method read as a value: the method, for every object a dispatcher serves.
        Ok(match (v, methods_of(&o.kind)) {
            (Value::Undefined, Some((methods, emitter))) => method_read(id, name, methods, emitter),
            (v, _) => v,
        })
    }

    fn object_call_method(&self, id: u64, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
        let o = obj(id)?;
        if tracing() {
            eprintln!("scriptw-electron: call {}.{name}({})", kind_name(&o.kind), args.iter().map(|a| values::inspect(a, 0).unwrap_or_else(|| objects::to_display(a))).collect::<Vec<_>>().join(", "));
        }
        match &o.kind {
            Kind::App => app_call(&o, name, args),
            Kind::Process => process_call(&o, name, args),
            Kind::IpcMain => ipc_main_call(&o, name, args),
            Kind::IpcRenderer => ipc_renderer_call(&o, name, args),
            Kind::Window(win) => window_call(&o, *win, name, args),
            Kind::WebContents(win) => contents_call(&o, *win, name, args),
            Kind::Child(c) => child_call(&o, *c, name, args),
            Kind::Port => port_call(&o, name, args),
            Kind::ContextBridge => context_bridge_call(name, args),
            Kind::UtilityProcess => utility_process_call(name, args),
            Kind::Protocol => protocol_call(name, args),
            Kind::Shell => shell_call(name, args),
            Kind::Dialog => dialog_call(name, args),
            Kind::Menu(n) => menu::menu_call(&o, *n, name, args),
            Kind::Clipboard => desktop::clipboard_call(name, args),
            Kind::PowerMonitor => desktop::power_call(&o, name, args),
            Kind::Notification(n) => desktop::notification_call(&o, *n, name, args),
            Kind::SqliteDatabase(n) => sqlite::database_call(&o, *n, name, args),
            Kind::SqliteStatement(n) => sqlite::statement_call(&o, *n, name, args),
            Kind::CommandLine => command_line_call(name, args),
            Kind::Stream(fd) => stream_call(&o, *fd, name, args),
            _ => None,
        }
    }

    fn object_call(&self, id: u64, this: Option<u64>, args: &[Value]) -> Result<Value, String> {
        match obj(id).map(|o| o.kind.clone()) {
            Some(Kind::Func(f)) => f(this, args),
            Some(Kind::WindowCtor) => Err(abi::throw(values::new_error("TypeError", "Class constructor BrowserWindow cannot be invoked without 'new'"))),
            Some(Kind::NodeWorkerCtor) => Err(abi::throw(values::new_error("TypeError", "Class constructor Worker cannot be invoked without 'new'"))),
            _ => Err("not a function".into()),
        }
    }

    fn object_set(&self, id: u64, name: &str, value: &Value) -> Result<(), String> {
        let Some(o) = obj(id) else { return Ok(()) };
        match (&o.kind, name) {
            (Kind::App, "userAgentFallback") => {
                *locked(&UA_FALLBACK) = Some(objects::to_display(value));
                return Ok(());
            }
            (Kind::App, "name") => {
                let n = objects::to_display(value);
                with_app(|a| a.name = n);
                return Ok(());
            }
            (Kind::WebContents(_), "userAgent") => {
                *locked(&UA_PAGE) = Some(objects::to_display(value));
                return Ok(());
            }
            _ => {}
        }
        // Anything else the program keeps on the object, as a JavaScript object keeps an expando property.
        values::retain_value(value);
        let old = {
            let mut props = o.props.borrow_mut();
            match props.iter_mut().find(|(k, _)| k == name) {
                Some((_, slot)) => Some(std::mem::replace(slot, value.clone())),
                None => {
                    props.push((name.to_string(), value.clone()));
                    None
                }
            }
        };
        if let Some(old) = old {
            values::release_value(old);
        }
        Ok(())
    }

    fn object_callable(&self, id: u64) -> bool {
        matches!(obj(id).map(|o| o.kind.clone()), Some(Kind::Func(_) | Kind::WindowCtor | Kind::NodeWorkerCtor | Kind::MenuCtor | Kind::MenuItemCtor | Kind::NotificationCtor | Kind::SqliteDatabaseCtor | Kind::SqliteStatementCtor))
    }

    fn object_construct(&self, id: u64, args: &[Value]) -> Result<Value, String> {
        match obj(id).map(|o| o.kind.clone()) {
            Some(Kind::WindowCtor) => new_window(args),
            Some(Kind::NodeWorkerCtor) => start_child("worker", &to_path(&arg(args, 0)), false),
            Some(Kind::MenuCtor) => menu::construct_menu(),
            Some(Kind::MenuItemCtor) => menu::construct_item(args),
            Some(Kind::NotificationCtor) => desktop::new_notification(args),
            Some(Kind::SqliteDatabaseCtor) => sqlite::construct_database(args),
            Some(Kind::SqliteStatementCtor) => sqlite::new_statement_refused(),
            _ => Err("not a constructor".into()),
        }
    }

    fn object_released(&self, id: u64) {
        let gone = OBJS.with(|o| o.borrow_mut().remove(&id));
        if let Some(o) = gone {
            let listeners = std::mem::take(&mut *o.listeners.borrow_mut());
            for (_, f, _) in listeners {
                values::release_value(f);
            }
            let props = std::mem::take(&mut *o.props.borrow_mut());
            for (_, v) in props {
                values::release_value(v);
            }
        }
    }

    fn io_pending(&self) -> bool {
        if !workers::in_worker() && !with_app(|a| std::mem::replace(&mut a.started, true)) {
            started();
            keep_alive();
            queue(Task::Ready);
        }
        with_app(|a| !a.tasks.is_empty())
    }

    fn io_poll(&self) {
        let n = with_app(|a| a.tasks.len());
        for _ in 0..n {
            let Some(t) = with_app(|a| a.tasks.pop_front()) else { break };
            run(t);
        }
    }

    fn close_requested(&self) -> bool {
        if workers::in_worker() {
            return true;
        }
        let _op = objects::Op::enter();
        let open: Vec<u32> = with_app(|a| a.windows.iter().filter(|w| !w.destroyed).map(|w| w.id).collect());
        open.into_iter().all(close_asked)
    }

    fn reopen(&self, visible: bool) {
        if workers::in_worker() {
            return;
        }
        let _op = objects::Op::enter();
        // A Dock click: Electron's app `activate`, with whether a window shows.
        emit(&app_obj(), "activate", &[plain(&[]), Value::Bool(visible)]);
    }

    fn closed(&self) {
        if workers::in_worker() {
            return;
        }
        let _op = objects::Op::enter();
        let open: Vec<u32> = with_app(|a| a.windows.iter().filter(|w| !w.destroyed).map(|w| w.id).collect());
        for id in open {
            window_closed(id);
        }
        after_last_window();
    }

    fn uncaught(&self, from_promise: bool) -> bool {
        uncaught(from_promise)
    }
}

/// An exception nothing caught in the main process (a throw, a rejection nothing handled). `process`'s
/// `uncaughtException` listeners take it when there are any, as Node's do. Else, until a page's scripts start
/// (the main process's load: its module, top-level await included, and what its `ready` turn starts), it ends the
/// process as Node's policy has it: printed on stderr, Electron's error box first when a window is open, then
/// `process`'s `exit` with code 1. (Electron shows the box and stays up; decision 7 chose exit, so a run with no one at
/// the screen, a smoke run, ends instead of hanging.) After that the page's code shares this thread and an exception
/// cannot be told from the main process's, so it is reported as a renderer's is and the app goes on.
fn uncaught(from_promise: bool) -> bool {
    let p = named_obj("process", || Kind::Process);
    let handled = listener_count(&p, "uncaughtException") > 0;
    if !handled && with_app(|a| a.page_started) {
        return false;
    }
    let error = abi::take_exception().unwrap_or(Value::Undefined);
    if handled {
        let origin = if from_promise { "unhandledRejection" } else { "uncaughtException" };
        emit(&p, "uncaughtException", &[error.clone(), str_value(origin)]);
        values::release_value(error);
        return true;
    }
    let stack = match &error {
        Value::Object(r) => values::get(*r, "stack").ok().flatten().and_then(|s| match s {
            Value::Str(s) => Some(s),
            _ => None,
        }),
        _ => None,
    };
    let text = stack.unwrap_or_else(|| values::inspect(&error, 0).unwrap_or_else(|| objects::to_display(&error)));
    values::release_value(error);
    let label = if from_promise { "Unhandled promise rejection:" } else { "Uncaught" };
    eprintln!("{label} {text}");
    if scriptc_host::core::window::is_open() {
        let what = if from_promise { "Unhandled Promise Rejection" } else { "Uncaught Exception" };
        dialogs::error_box("A JavaScript error occurred in the main process", &format!("{what}:\n{text}"));
    }
    with_app(|a| a.quitting = true);
    emit(&p, "exit", &[Value::Number(1.0)]);
    exit_now(1)
}

/// `import.meta` where the program reads it from the host (its `env`; on the native lane `url` is compiled in). `env` has
/// what every Vite production build has.
fn import_meta() -> Value {
    let main = with_app(|a| a.main.clone());
    let env = plain(&[
        ("MODE", str_value("production".to_string())),
        ("BASE_URL", str_value("/".to_string())),
        ("DEV", Value::Bool(false)),
        ("PROD", Value::Bool(true)),
        ("SSR", Value::Bool(false)),
    ]);
    plain(&[("url", str_value(file_url(&format!("{}/{main}", root())))), ("env", env)])
}

static HOST: ElectronHost = ElectronHost;
scriptc_host::export_host!(HOST);
