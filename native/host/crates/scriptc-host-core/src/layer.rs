//! What an embedder adds to the host: one [`Layer`], found at link time ([`get`]), every method with the generic
//! host's own default. The facade's `export_host!` defines it; its `default-entry` feature links the default
//! ([`Generic`]).
//!
//! The seams, cold paths all (the host's hot calls, property reads and writes and method calls on its objects,
//! dispatch on the object's kind as before and never reach the layer):
//! - **host modules and globals**: a module call is the layer's first ([`Layer::module_call`]; `None` falls through
//!   to the host's own); a global is the layer's first ([`Layer::global`]), as are the functions it names
//!   ([`Layer::global_function`], [`Layer::call_global`]); a worker's globals its scope lacks ([`Layer::worker_global`]);
//! - **the layer's own objects**: host objects the layer makes (objects.rs `new_layer_object`) whose members, calls and
//!   construction it answers ([`Layer::object_get`] and the rest), as the host answers its own kinds (only an object of
//!   the layer's ever reaches these);
//! - **the loop**: work the layer waits on ([`Layer::io_pending`], [`Layer::io_poll`]) and the turn's frame hook
//!   ([`Layer::before_frame`]);
//! - **the scene**: what the window composites under the document, from the layer's GPU stream ([`Layer::scene`] and
//!   the rest of the scene methods); none by default (the document alone);
//! - **the page's files**: where they are read ([`Layer::files`]: the disk by default) and what is done to the page's
//!   HTML before it is parsed ([`Layer::page_html`]);
//! - **the process's life**: its start ([`Layer::prepare`]), the window's heartbeat, first frame and close, its log
//!   folder, how a child process is started;
//! - **the network**: [`Layer::net_user_agent`], [`Layer::net_cache_key`], [`Layer::net_redact`],
//!   [`Layer::net_in_scope`], [`Layer::net_middleware`], [`Layer::remote_for`] (net.rs).

use std::path::{Path, PathBuf};
use std::time::Duration;

#[cfg(feature = "gpu")]
use gpu_stream_wgpu::{SceneFrame, wgpu};

use crate::config::Config;
use crate::modules::Failure;
use crate::objects::Value;

/// Where the page's files are read: the disk ([`Disk`]), or a host's own store.
pub trait PageFiles: Sync {
    fn read(&self, path: &Path) -> std::io::Result<Vec<u8>>;
    fn is_file(&self, path: &Path) -> bool;
    /// Every file under `dir`, at any depth.
    fn files_under(&self, dir: &Path) -> Vec<PathBuf>;
}

/// The page's files on disk.
pub struct Disk;

impl PageFiles for Disk {
    fn read(&self, path: &Path) -> std::io::Result<Vec<u8>> {
        std::fs::read(path)
    }
    fn is_file(&self, path: &Path) -> bool {
        path.is_file()
    }
    fn files_under(&self, dir: &Path) -> Vec<PathBuf> {
        fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
            let Ok(entries) = std::fs::read_dir(dir) else { return };
            for e in entries.flatten() {
                let p = e.path();
                if p.is_dir() {
                    walk(&p, out);
                } else {
                    out.push(p);
                }
            }
        }
        let mut out = Vec::new();
        walk(dir, &mut out);
        out
    }
}

#[allow(unused_variables)]
pub trait Layer: Sync + 'static {
    /// Who the host runs as (config.rs).
    fn config(&self) -> &Config {
        &crate::config::DEFAULT
    }

    /// The folder the page's storage is kept in (asked on every thread); None is the config's app folder.
    fn data_dir(&self) -> Option<PathBuf> {
        None
    }

    /// The process's start: the vtable's first request (`scr_host_ops`), before anything else the host does. Once per
    /// process is the layer's to ensure (it is asked again by each instance).
    fn prepare(&self) {}

    // Host modules and globals.

    /// A host module's function (`import { f } from "<module>"`): `None` when the layer has no such module.
    fn module_call(&self, module: &str, name: &str, args: &[Value]) -> Option<Result<Value, Failure>> {
        None
    }
    /// A global the layer defines (asked before the host's own, on every thread but a worker's).
    fn global(&self, name: &str) -> Option<Value> {
        None
    }
    /// Whether `name` is one of the layer's global functions ([`Layer::call_global`] answers its calls).
    fn global_function(&self, name: &str) -> bool {
        false
    }
    /// A call of one of the layer's global functions.
    fn call_global(&self, name: &str, args: &[Value]) -> Result<Value, String> {
        Err(format!("{name} is not a function"))
    }
    /// Whether a page's `Worker` is there to read (`x instanceof Worker`, `typeof Worker`) once the executable has worker
    /// pieces. Off by default: objects.rs says why.
    fn worker_constructor(&self) -> bool {
        false
    }

    /// A global a worker's code reads that its scope does not have (asked after the scope's own, on a worker's thread
    /// only: [`Layer::global`] is never asked there).
    fn worker_global(&self, name: &str) -> Option<Value> {
        None
    }

    // The layer's own objects (objects.rs `new_layer_object`): host objects whose members, calls and construction the
    // layer answers, each by the id the layer gave it. The defaults are a plain object with no members.

    /// A member read (`obj.name`); undefined when the object has no such member.
    fn object_get(&self, id: u64, name: &str) -> Result<Value, String> {
        Ok(Value::Undefined)
    }
    /// A member write (`obj.name = value`; `value` is borrowed: retain what is kept).
    fn object_set(&self, id: u64, name: &str, value: &Value) -> Result<(), String> {
        Err(format!("cannot set '{name}' on this host object"))
    }
    /// A method call (`obj.name(...args)`); `None` reads the member and calls it with the object as its receiver.
    fn object_call_method(&self, id: u64, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
        None
    }
    /// A call of the object itself (`obj(...args)`), when [`Layer::object_callable`] says it is a function.
    fn object_call(&self, id: u64, this: Option<u64>, args: &[Value]) -> Result<Value, String> {
        Err("not a function".into())
    }
    /// Whether the object is a function (`typeof obj === "function"`).
    fn object_callable(&self, id: u64) -> bool {
        false
    }
    /// `new obj(...args)`.
    fn object_construct(&self, id: u64, args: &[Value]) -> Result<Value, String> {
        Err("not a constructor".into())
    }
    /// The object's own enumerable keys (`Object.keys(obj)`).
    fn object_keys(&self, id: u64) -> Vec<String> {
        Vec::new()
    }
    /// The host dropped its last count on the object: the id is the layer's to forget.
    fn object_released(&self, id: u64) {}

    // The loop.

    /// Whether the layer waits on something the loop must keep turning for.
    fn io_pending(&self) -> bool {
        false
    }
    /// One look at what the layer waits on (each loop turn, after the host's own I/O).
    fn io_poll(&self) {}
    /// Before a frame's callbacks run (and before a timer armed as a frame).
    fn before_frame(&self) {}

    // The scene (the layer's GPU stream, composited under the document).

    /// The scene's last finished frame.
    #[cfg(feature = "gpu")]
    fn scene(&self) -> Option<SceneFrame> {
        None
    }
    /// The canvas the scene is drawn for: its drawing buffer's size and its box (x, y, w, h in CSS pixels).
    fn canvas_frame(&self) -> Option<((u32, u32), [f32; 4])> {
        None
    }
    /// The views' scenes, each with its canvas's box.
    #[cfg(feature = "gpu")]
    fn view_frames(&self) -> Vec<([f32; 4], SceneFrame)> {
        Vec::new()
    }
    /// The window's size changed (device pixels).
    fn resize(&self, width: u32, height: u32) {}
    /// Waits up to `max` for a stream that is executing to finish; whether one did.
    fn await_streams(&self, max: Duration) -> bool {
        false
    }
    /// The render thread's executor asks for a composite.
    fn request_composite(&self) {}
    /// Whether a render thread's executor drives the window's presents.
    fn render_executor_ready(&self) -> bool {
        false
    }
    /// The window's device was made: the layer may watch it (lost, uncaptured errors).
    #[cfg(feature = "gpu")]
    fn watch_window_device(&self, device: &wgpu::Device) {}
    /// Features the window's device asks for beyond the web's, for the layer's pipeline cache under `dir`.
    #[cfg(feature = "gpu")]
    fn pipeline_cache_features(&self, adapter: &wgpu::Adapter, dir: &Path) -> wgpu::Features {
        wgpu::Features::empty()
    }
    /// Writes the pipeline cache (each so often, and at the end: `force`).
    fn save_pipeline_cache(&self, force: bool) {}
    /// A periodic trace line about the scene's stream, when tracing.
    fn trace_report(&self) -> Option<String> {
        None
    }

    // The page's files.

    /// Where the page and the files it names are read.
    fn files(&self) -> &dyn PageFiles {
        &Disk
    }
    /// Whether the files beside the executable are the layer's alone ([`Layer::carries`]), never the disk's.
    fn carries_files(&self) -> bool {
        false
    }
    /// Whether the layer carries `rel` (a path relative to the executable's folder).
    fn carries(&self, rel: &str) -> bool {
        false
    }
    /// The page's HTML before it is parsed (its stylesheets linked, say); `path` is the page's file.
    fn page_html(&self, html: &str, path: &Path) -> String {
        html.to_string()
    }

    // The process's life.

    /// The window's heartbeat (each turn of its loop).
    fn heartbeat(&self) {}
    /// The window showed its first frame.
    fn shown(&self) {}
    /// The window closed.
    fn closed(&self) {}
    /// A close the user or the page asked for (the window's close button, Command-W, the page's `window.close()`): true
    /// lets the window close, false keeps it open (an Electron window's `close` listener called `preventDefault()`).
    fn close_requested(&self) -> bool {
        true
    }
    /// A click on the app's Dock icon; `visible` says whether a window showed (macOS: Electron's app `activate`).
    fn reopen(&self, visible: bool) {}
    /// An exception nothing caught on the main thread (a throw, or a rejection nothing handled when `from_promise`),
    /// still pending in the program (abi::take_exception moves it out): true when the layer took it, else the host
    /// reports it as a browser does and goes on. A layer may end the process here.
    fn uncaught(&self, from_promise: bool) -> bool {
        false
    }
    /// Where logs and crash files go.
    fn log_dir(&self) -> Option<PathBuf> {
        None
    }
    /// Starts a child process (a layer may hand it the process's own standard handles).
    fn spawn(&self, command: &mut std::process::Command) -> std::io::Result<std::process::Child> {
        command.spawn()
    }
    /// The materials the window's layer effects draw their edge motifs from (blitz-ui `layer_effects::materials`): a
    /// KTX2 file of BC7 blocks baked for the GPU, uploaded as it is, or an encoded image, a column of square RGBA tiles.
    /// None, the default: the motifs are procedural.
    fn effect_materials(&self) -> Option<&'static [u8]> {
        None
    }
    /// What follows the product and version in `navigator.userAgent` (a store's name, say).
    fn user_agent_suffix(&self) -> String {
        String::new()
    }
    /// The whole of `navigator.userAgent`, when the layer sets it (asked on every thread, each read).
    fn user_agent(&self) -> Option<String> {
        None
    }
    /// A page's `fetch()` of a URL whose scheme the host does not carry itself (not http, https, file, data or blob):
    /// the layer's answer, a promise of the Response or the Response, for `request` (a Request host object, borrowed).
    /// None fails the fetch as a network error, as before. The main thread's loop asks for a worker's fetch too.
    fn scheme_fetch(&self, request: &Value) -> Option<Value> {
        None
    }

    // The network.

    /// Some for a page whose http(s) requests go as a browser's cross-site ones do (cors.rs): the cookies, headers and
    /// redirects of fetch(), no remote document in an iframe, and, when it holds true, CORS and the request modes too.
    /// None by default: an embedder's page reads its own servers.
    fn page_rules(&self) -> Option<bool> {
        None
    }
    /// The HTTP client's User-Agent header.
    fn net_user_agent(&self) -> String {
        let c = self.config();
        format!("{}/{}", c.product, c.version)
    }
    /// The HTTP cache's key for a request.
    fn net_cache_key(&self, method: &str, uri: &str) -> String {
        format!("{method}:{uri}")
    }
    /// `text` with what must stay out of logs replaced.
    fn net_redact(&self, text: &str) -> String {
        text.to_string()
    }
    /// Whether `url` is inside the scope a redirect may not leave.
    fn net_in_scope(&self, url: &url::Url) -> bool {
        false
    }
    /// The HTTP client's middleware below the cache.
    #[cfg(feature = "net")]
    fn net_middleware(&self, builder: reqwest_middleware::ClientBuilder) -> reqwest_middleware::ClientBuilder {
        builder
    }
    /// The remote URL a file missing from the document root streams from.
    fn remote_for(&self, root: &Path, path: &Path, query: Option<&str>) -> Option<url::Url> {
        None
    }
}

/// The generic host with no layer: every default.
pub struct Generic;

impl Layer for Generic {}

unsafe extern "Rust" {
    /// The layer, defined once in the link (the facade's `export_host!`, or its `default-entry` feature).
    safe fn __scriptc_host_layer() -> &'static dyn Layer;
}

/// The layer in force.
#[inline]
pub fn get() -> &'static dyn Layer {
    __scriptc_host_layer()
}

/// Names the program's layer: a `static` whose type implements [`Layer`]. Exactly one in a link.
#[macro_export]
macro_rules! export_host {
    ($layer:path) => {
        #[doc(hidden)]
        #[unsafe(no_mangle)]
        pub fn __scriptc_host_layer() -> &'static dyn $crate::layer::Layer {
            &$layer
        }
    };
}
