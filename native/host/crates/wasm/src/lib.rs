//! The native host's WebAssembly engine: wasmtime with one configuration, shared by the host (scriptc-host-core's
//! `wasm` feature, which serves the `WebAssembly` global) and the build-time precompiler (`scriptc-wasm-aot`, this
//! crate's binary). A precompiled module loads only into an engine configured as the one that wrote it, so both take
//! [`config`] from here.
//!
//! Precompiled modules: a build step that knows the program's `.wasm` files (the Electron generator) writes each as
//! `<sha256 of its bytes>.cwasm` into a folder ([`DIR`] beside the executable). At run time, bytes handed to
//! `WebAssembly.compile` (or `instantiate`, `new WebAssembly.Module`) are hashed and the matching file is mapped
//! ([`Engine::precompiled`]); bytes with no match compile with Cranelift when the `jit` feature is linked, and fail
//! with a CompileError naming the hash when it is not.

use std::path::{Path, PathBuf};

pub use wasmtime;

/// The folder beside the executable that holds the precompiled modules.
pub const DIR: &str = "scriptw-wasm";

/// The precompiled module's file extension.
pub const EXT: &str = "cwasm";

/// Whether this build compiles WebAssembly at run time (Cranelift linked).
pub const JIT: bool = cfg!(feature = "jit");

/// The engine's configuration, the same for the host and the precompiler.
///
/// - Linear memories never move (`memory_may_move(false)` over wasmtime's 4 GiB reservation on 64-bit hosts): the
///   program's typed arrays over `memory.buffer` alias the memory itself, which must stay where it is for as long as
///   any of them lives (the host keeps every store for its thread's life).
/// - The wasm proposals are wasmtime's defaults for Cranelift with GC types (externref), and threads: shared memories
///   and atomics, which a module built for threads uses (it imports a shared memory). Wasmtime ranks creating a
///   shared memory tier 2 (no security releases for it), so it is a switch of its own (`shared_memory`); the modules
///   are the app's own, shipped with it. A shared memory is not handed to another thread (postMessage does not carry
///   one), so it serves one thread, as an ordinary memory does.
pub fn config() -> wasmtime::Config {
    let mut c = wasmtime::Config::new();
    c.memory_may_move(false);
    c.wasm_threads(true);
    c.shared_memory(true);
    c
}

/// The key a module's bytes are found under: their SHA-256, in lowercase hex.
pub fn key(bytes: &[u8]) -> String {
    use sha2::Digest;
    let digest = sha2::Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

/// The precompiled module's file name for these bytes.
pub fn artifact_name(bytes: &[u8]) -> String {
    format!("{}.{EXT}", key(bytes))
}

/// The engine and where it looks for precompiled modules.
pub struct Engine {
    pub engine: wasmtime::Engine,
    dirs: Vec<PathBuf>,
}

impl Engine {
    /// The engine over [`config`], looking for precompiled modules in `dirs` (in order).
    pub fn new(dirs: Vec<PathBuf>) -> wasmtime::Result<Engine> {
        Ok(Engine { engine: wasmtime::Engine::new(&config())?, dirs })
    }

    /// The precompiled module for these bytes, when one of the folders holds it: Ok(None) when none does.
    pub fn precompiled(&self, bytes: &[u8]) -> wasmtime::Result<Option<wasmtime::Module>> {
        let name = artifact_name(bytes);
        for dir in &self.dirs {
            let path = dir.join(&name);
            if path.is_file() {
                // SAFETY: the file is one the precompiler wrote for this engine's configuration (its name is the bytes'
                // hash, and deserialize checks the wasmtime version and configuration it was written for). It is mapped,
                // not copied; it must not change while the module lives (the app's own files).
                return unsafe { wasmtime::Module::deserialize_file(&self.engine, &path) }.map(Some);
            }
        }
        Ok(None)
    }

    /// A module from its bytes: the precompiled one, else (with the `jit` feature) compiled now.
    pub fn module(&self, bytes: &[u8]) -> Result<wasmtime::Module, ModuleError> {
        if let Some(m) = self.precompiled(bytes).map_err(|e| ModuleError::Precompiled(format!("{e:#}")))? {
            return Ok(m);
        }
        #[cfg(feature = "jit")]
        {
            wasmtime::Module::new(&self.engine, bytes).map_err(|e| ModuleError::Compile(format!("{e:#}")))
        }
        #[cfg(not(feature = "jit"))]
        {
            // Invalid bytes fail as invalid (validation needs no compiler); valid ones need the precompiled module.
            wasmtime::Module::validate(&self.engine, bytes).map_err(|e| ModuleError::Compile(format!("{e:#}")))?;
            Err(ModuleError::NotPrecompiled(key(bytes)))
        }
    }

    /// Precompiles `bytes` into `dir` (the precompiler; needs the `jit` feature): the file written.
    #[cfg(feature = "jit")]
    pub fn precompile_into(&self, bytes: &[u8], dir: &Path) -> wasmtime::Result<PathBuf> {
        let out = dir.join(artifact_name(bytes));
        std::fs::create_dir_all(dir)?;
        std::fs::write(&out, self.engine.precompile_module(bytes)?)?;
        Ok(out)
    }
}

/// Why a module could not be made from bytes.
#[derive(Debug)]
pub enum ModuleError {
    /// The bytes are not a valid module (WebAssembly.CompileError).
    Compile(String),
    /// A precompiled module was found but could not be loaded (another wasmtime or configuration wrote it).
    Precompiled(String),
    /// Valid bytes with no precompiled module, in a build without a compiler: the bytes' key.
    NotPrecompiled(String),
}

impl std::fmt::Display for ModuleError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ModuleError::Compile(m) => f.write_str(m),
            ModuleError::Precompiled(m) => write!(f, "the precompiled module could not be loaded: {m}"),
            ModuleError::NotPrecompiled(key) => write!(
                f,
                "this executable runs precompiled WebAssembly only (no compiler is linked), and no precompiled module matches these bytes (sha256 {key}); precompile the module when the app is built ({DIR}/{key}.{EXT} beside the executable), or link the host with its JIT"
            ),
        }
    }
}

/// The folders a host looks in by default: SCRIPTW_WASM_DIR (a list, as PATH), then `scriptw-wasm` beside `exe_dir`.
pub fn default_dirs(exe_dir: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("SCRIPTW_WASM_DIR").map(|v| std::env::split_paths(&v).collect()).unwrap_or_default();
    if let Some(d) = exe_dir {
        dirs.push(d.join(DIR));
    }
    dirs
}
