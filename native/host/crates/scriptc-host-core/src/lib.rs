//! The native host for scriptc's LLVM-native programs: the host island ABI (`packages/runtime/src/scr_host_island.h`)
//! answered in Rust. A program compiled straight to native code reaches `document`, `console`, timers, `fetch` and
//! the rest of a page's platform here, through one vtable, with no JavaScript engine linked.
//!
//! Host objects are reference-counted entries in one table; a reference is the entry's index + 1 and stays the same
//! for the object's life (identity: `a === b` is reference equality). Compiled functions the program hands over are
//! closure references the host calls back through `scr_host_closure_call`.
//!
//! An embedder adds its own modules, globals, scene and process life through a [`layer::Layer`] (the facade's
//! `export_host!`). The modules are public for the layer's use; the host's API proper is the layer trait.

#![allow(clippy::all)]

/// How the host was built, as a symbol of the archive: the generator tells an app compiled for size when its host is not
/// the small one (packages/compiler/src/electron/host-archive.ts), wherever the archive lies.
#[cfg(scriptc_host_small)]
#[unsafe(no_mangle)]
#[allow(non_upper_case_globals)]
pub static scriptc_host_build_small: u8 = 1;
#[cfg(not(scriptc_host_small))]
#[unsafe(no_mangle)]
#[allow(non_upper_case_globals)]
pub static scriptc_host_build_release: u8 = 1;

pub mod abi;
pub mod abort;
// AudioContext and its nodes on the native Web Audio graph (audio-engine, audio-decode; Windows for now).
#[cfg(all(windows, feature = "audio"))]
pub mod audio;
pub mod bitmap;
pub mod channels;
mod collate;
// Retained compositor layers in the Windows window (SCRIPTC_HOST_LAYERS).
#[cfg(all(feature = "window", windows))]
pub mod compositor_layers;
#[cfg(all(feature = "window", windows))]
pub mod layer_effect_hooks;
pub mod config;
pub mod cors;
pub mod dom;
pub mod drawable;
// SCRIPTC_HOST_FRAME_CPU: per-thread CPU and GPU time per display refresh (the Windows window).
#[cfg(all(windows, feature = "window"))]
pub mod frame_cpu;
// DOMMatrix and DOMPoint (geometry.rs is dom.rs's own: boxes and points of the laid-out document).
#[path = "dom_matrix.rs"]
pub mod geometry;
mod reflect;
pub mod relay;
#[cfg(windows)]
pub mod harden;
pub mod intl;
pub mod launch;
pub mod layer;
// One launch's log held under a cap.
#[cfg(windows)]
pub mod log_cap;
pub mod modules;
pub mod net;
pub mod objects;
// SCRIPTC_HOST_TRACE_PAINT: frames, inputs and injections on the wall clock (the macOS window).
pub mod paint_trace;
pub mod observers;
pub mod intersections;
pub mod opfs;
pub mod idb;
pub mod images;
#[cfg(feature = "gpu")]
pub mod page_gpu;
#[cfg(feature = "gpu")]
pub mod web_gpu;
pub mod page;
pub mod prototypes;
#[cfg(windows)]
pub mod profile;
// RTCPeerConnection and RTCDataChannel on webrtc-rs (the webrtc feature; Windows and Android).
#[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
pub mod rtc;
pub mod streams;
mod user_timing;
pub mod timers;
pub mod values;
// WebAssembly on wasmtime (the wasm feature).
#[cfg(feature = "wasm")]
pub mod wasm;
pub mod web;
pub mod app_menu;
pub mod window;
pub mod workers;
pub mod xhr;
pub mod render_thread;

pub use abi::scr_host_ops;
#[cfg(feature = "gpu")]
pub use gpu_stream_wgpu;
pub use {blitz_dom, blitz_traits, url};

/// Where the host keeps the page's storage by default (localStorage, IndexedDB, OPFS): the layer's folder for it, else the
/// app's (config.rs).
pub fn app_dir() -> Option<std::path::PathBuf> {
    layer::get().data_dir().or_else(config::app_dir)
}

/// The directory the executable's files are in: its own folder, or for an executable in a macOS app bundle
/// (`<name>.app/Contents/MacOS`) the bundle's `Contents/Resources/app` when that folder is there (codesign seals only
/// code in Contents/MacOS; a packaged Electron app's files are in Resources/app too). An installed build's read-only
/// files are named as if they were beside it (the page, its document root); a layer may carry them instead
/// ([`layer::Layer::carries_files`]).
pub fn exe_dir() -> Option<std::path::PathBuf> {
    static DIR: std::sync::OnceLock<Option<std::path::PathBuf>> = std::sync::OnceLock::new();
    DIR.get_or_init(|| {
        let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
        if cfg!(target_os = "macos")
            && dir.file_name().is_some_and(|n| n == "MacOS")
            && let Some(contents) = dir.parent().filter(|c| c.file_name().is_some_and(|n| n == "Contents"))
            && contents.parent().and_then(|b| b.extension()).is_some_and(|e| e == "app")
        {
            let resources = contents.join("Resources").join("app");
            if resources.is_dir() {
                return Some(resources);
            }
        }
        Some(dir)
    })
    .clone()
}

/// `rel` beside the executable, when it is there: an input's default when its environment variable is unset (the
/// variables win). A layer that carries its files answers from them alone (a file or a directory of them), never from
/// the disk.
pub fn installed(rel: &str) -> Option<std::path::PathBuf> {
    let layer = layer::get();
    if layer.carries_files() {
        return layer.carries(rel).then(|| beside_exe(rel));
    }
    exe_dir().map(|d| d.join(rel)).filter(|p| p.exists())
}

/// `rel` beside the executable, whether or not it is there (a default to name in an error).
pub fn beside_exe(rel: &str) -> std::path::PathBuf {
    exe_dir().unwrap_or_default().join(rel)
}

/// The user's home folder: HOME, else (Windows) USERPROFILE.
pub fn home_dir() -> Option<std::path::PathBuf> {
    std::env::var_os("HOME").or_else(|| if cfg!(windows) { std::env::var_os("USERPROFILE") } else { None }).map(std::path::PathBuf::from)
}

/// A page file's bytes, as the layer reads them (its carried files, else the disk).
pub fn read(path: &std::path::Path) -> std::io::Result<Vec<u8>> {
    layer::get().files().read(path)
}

/// Whether `path` is a page file, as the layer reads them.
pub fn is_file(path: &std::path::Path) -> bool {
    layer::get().files().is_file(path)
}

/// A page file's text, as the layer reads them.
pub fn read_to_string(path: &std::path::Path) -> std::io::Result<String> {
    String::from_utf8(read(path)?).map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))
}
