//! scriptc-wasm-aot: precompiles WebAssembly modules for the native host (scriptc-wasm's engine configuration), each
//! into `<out>/<sha256 of its bytes>.cwasm`, where the host finds it when the program hands it those bytes.
//!
//!   scriptc-wasm-aot --out <dir> <module.wasm>...
//!
//! Prints one JSON line per module: {"file", "key", "artifact", "bytes", "artifactBytes", "ms"}.

use std::path::PathBuf;
use std::time::Instant;

fn main() {
    let mut args = std::env::args().skip(1);
    let mut out: Option<PathBuf> = None;
    let mut inputs = Vec::new();
    while let Some(a) = args.next() {
        match a.as_str() {
            "--out" => out = args.next().map(PathBuf::from),
            "--version" => {
                println!("scriptc-wasm-aot (wasmtime 51.0.1)");
                return;
            }
            _ => inputs.push(PathBuf::from(a)),
        }
    }
    let Some(out) = out else {
        eprintln!("usage: scriptc-wasm-aot --out <dir> <module.wasm>...");
        std::process::exit(2);
    };
    let engine = scriptc_wasm::Engine::new(Vec::new()).unwrap_or_else(|e| fail(&format!("the engine: {e:#}")));
    for input in inputs {
        let bytes = std::fs::read(&input).unwrap_or_else(|e| fail(&format!("{}: {e}", input.display())));
        let t = Instant::now();
        let artifact = engine.precompile_into(&bytes, &out).unwrap_or_else(|e| fail(&format!("{}: {e:#}", input.display())));
        let size = std::fs::metadata(&artifact).map(|m| m.len()).unwrap_or(0);
        println!(
            "{{\"file\":{},\"key\":\"{}\",\"artifact\":{},\"bytes\":{},\"artifactBytes\":{},\"ms\":{}}}",
            json(&input.display().to_string()),
            scriptc_wasm::key(&bytes),
            json(&artifact.display().to_string()),
            bytes.len(),
            size,
            t.elapsed().as_millis()
        );
    }
}

fn fail(message: &str) -> ! {
    eprintln!("scriptc-wasm-aot: {message}");
    std::process::exit(1);
}

fn json(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}
