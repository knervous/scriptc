#!/usr/bin/env node
// Builds the native Electron host's archives (crate scriptc-electron-host) for `project-gen --electron --native`, into
// target/release, where the generator looks for them. The build's source paths are remapped (rust-remap.mjs), so an app
// linked with it carries none of this machine's.
//
//   node native/host/scripts/build-electron-host.mjs [--small] [--locked] [--wasm=aot|jit|aot,jit|none] [--no-net]
//
// --small: the host of a shipped app, into target/small (Cargo.toml's `small` profile: compiled for size where no
// frame runs it and optimized as one module: smaller, as fast, a much slower build). The generator links it for an app compiled for size
// (--small there too) when it is built. The precompiler runs on the build machine, so it stays the release build's.
//
// - libscriptc_electron_host.a (scriptc_electron_host.lib on Windows): the host without WebAssembly, which an app whose
//   code never reaches `WebAssembly` links.
// - libscriptc_electron_host_wasm.a: the host with the `wasm` service, which the generator links instead when the app's
//   code reaches `WebAssembly` (the compiler's host-features.ts). It runs modules precompiled at build time (wasmtime's
//   runtime alone). --wasm=aot (the default) builds it.
// - libscriptc_electron_host_net.a: the host with the network and WebAssembly, linked when the app's code can reach the
//   network (the compiler's hostLibNet). --no-net leaves it out.
// - libscriptc_electron_host_wasm_jit.a: that with Cranelift too, so bytes no precompiled module matches compile at
//   run time; the generator links it for an app whose config sets `wasmJit` (--wasm-jit). --wasm=jit builds it,
//   --wasm=aot,jit both, --wasm=none neither (nor the precompiler).
// - scriptc-wasm-aot: the precompiler the generator runs over the app's .wasm files (crate scriptc-wasm, with
//   Cranelift), writing <out>/scriptw-wasm/<sha256>.cwasm beside the executable.
//
// The archives are one crate built with several feature sets: cargo keeps each set's objects apart and shares every
// other crate's, so a rebuild of any is incremental. All land at the crate's one output name, so the wasm ones build
// first and are copied aside.
//
// Under a GNU make jobserver (MAKEFLAGS: make, or a machine-wide pool; scripts/jobserver.mjs) cargo and its rustc
// processes take their job slots from it instead of running one rustc per core.
import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { remapRustflags } from "./rust-remap.mjs";
import { cargoJobserverEnv, jobserverAuth } from "../../../scripts/jobserver.mjs";

const hostRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const extra = args.filter((a) => a === "--locked");
const wasmArg = args.find((a) => a.startsWith("--wasm="))?.slice("--wasm=".length) ?? "aot";
const wasm = wasmArg === "none" ? [] : wasmArg.split(",");
if (wasm.length === 0 ? wasmArg !== "none" : !wasm.every((w) => w === "aot" || w === "jit")) {
  throw new Error(`--wasm=${wasmArg}: expected aot, jit, aot,jit or none`);
}
const net = !args.includes("--no-net");
const small = args.includes("--small");
const unknown = args.filter((a) => a !== "--small" && a !== "--locked" && a !== "--no-net" && !a.startsWith("--wasm="));
if (unknown.length > 0) throw new Error(`unknown arguments: ${unknown.join(" ")}`);

const env = cargoJobserverEnv(remapRustflags());
if (jobserverAuth(env) !== null) console.log(`build-electron-host: cargo takes its job slots from the jobserver ${jobserverAuth(env)}`);
const cargo = (cargoArgs, profile = small ? "small" : "release") => execFileSync("cargo", ["build", "--profile", profile, ...extra, ...cargoArgs], { cwd: hostRoot, env, stdio: "inherit" });
const release = join(hostRoot, "target", small ? "small" : "release");
const lib = (stem) => (process.platform === "win32" ? `${stem}.lib` : `lib${stem}.a`);

for (const mode of wasm) {
  const stem = mode === "jit" ? "scriptc_electron_host_wasm_jit" : "scriptc_electron_host_wasm";
  cargo(["-p", "scriptc-electron-host", "--features", mode === "jit" ? "wasm-jit,net" : "wasm"]);
  copyFileSync(join(release, lib("scriptc_electron_host")), join(release, lib(stem)));
  console.log(`build-electron-host: ${join(release, lib(stem))} (WebAssembly: ${mode === "jit" ? "precompiled modules and Cranelift" : "precompiled modules"})`);
}
if (net) {
  cargo(["-p", "scriptc-electron-host", "--features", "net,wasm"]);
  copyFileSync(join(release, lib("scriptc_electron_host")), join(release, lib("scriptc_electron_host_net")));
  console.log(`build-electron-host: ${join(release, lib("scriptc_electron_host_net"))} (the network and WebAssembly)`);
}
cargo(["-p", "scriptc-electron-host"]);
console.log(`build-electron-host: ${join(release, lib("scriptc_electron_host"))}`);
if (wasm.length > 0) {
  cargo(["-p", "scriptc-wasm", "--features", "jit", "--bin", "scriptc-wasm-aot"], "release");
  console.log(`build-electron-host: ${join(hostRoot, "target", "release", process.platform === "win32" ? "scriptc-wasm-aot.exe" : "scriptc-wasm-aot")}`);
}
