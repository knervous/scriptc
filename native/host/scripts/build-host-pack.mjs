#!/usr/bin/env node
// Builds a host pack directory: one archive of the generic host per feature set, side by side, and the pack's
// host-pack.json (packages/compiler/src/backend/host-island.ts, schema scriptw.host-pack.v2).
//
//   node native/host/scripts/build-host-pack.mjs --out <dir> [--target <rust triple>] [--sets full,ui,headless,offline,electron] [--small]
//
// --small: the archives for shipped apps (Cargo.toml's `small` profile: smaller, as fast, a much slower build).
//
// The sets, as cargo features of scriptc-host, and the host services each holds (the compiler's host-features.ts
// picks the smallest set holding what a program reaches):
//   full      the defaults: window, gpu, audio, net, rtc               artifacts/libscriptc_host.a
//   ui        default-entry,window,net: window, gpu, net               artifacts/libscriptc_host_ui.a
//   headless  default-entry,net: net                                   artifacts/libscriptc_host_headless.a
//   offline   default-entry: none (the document, timers, storage)      artifacts/libscriptc_host_offline.a
//   wasm      the defaults and wasm: full's, and WebAssembly           artifacts/libscriptc_host_wasm.a
//             (wasmtime, precompiled modules only: a program that never names WebAssembly never links it)
//   wasm-jit  the defaults and wasm-jit: wasm's, and wasmtime's JIT    artifacts/libscriptc_host_wasm_jit.a
//             (Cranelift, so modules made at run time compile; a program takes it with the compiler's wasmJit
//             option or --host-features wasm-jit, never by its reach alone)
// Each platform's default sets: Linux full, headless, offline, wasm, wasm-jit (its window builds nothing, so ui would be
// headless with the GPU); Windows and macOS all six; Android full and ui (its host starts from the window's Activity).
//
// The native Electron host (crate scriptc-electron-host, project-gen --electron --native) ships beside the sets, never
// among them: the compiler's set selection does not see it. `--sets ...,electron` adds its archive, its wasm build and
// its build with the network, `electron-wasm-jit` the JIT build, under the manifest's `electron` key with link arguments of their own:
//   electron                the host                                artifacts/libscriptc_electron_host.a
//                           and with WebAssembly (precompiled)      artifacts/libscriptc_electron_host_wasm.a
//                           with the network and WebAssembly        artifacts/libscriptc_electron_host_net.a
//   electron-wasm-jit       with the network, WebAssembly, Cranelift artifacts/libscriptc_electron_host_wasm_jit.a
// A pack with an Electron wasm archive also carries the precompiler the generator runs over an app's .wasm files
// (crate scriptc-wasm's scriptc-wasm-aot, built from the same sources, so its modules load into the pack's hosts):
//                                                                   bin/scriptc-wasm-aot (.exe on Windows)
//
// linkArgs is one list for every archive the pack holds: the full set's `native-static-libs` (rustc's own order),
// then each other set's libraries the list does not have yet. On Android, `exports` lists the archive's entry points
// the platform calls (JNI_OnLoad, Java_*), and every archive must define each of them, since the link roots them.
//
// Cross targets take their C toolchain from the caller's environment, as cargo does: CC_<target>, CXX_<target>,
// AR_<target> and CARGO_TARGET_<TARGET>_LINKER (the NDK's clang for Android, with ANDROID_SYSROOT, ANDROID_API and
// glslangValidator). x86_64-pc-windows-gnullvm sets them itself unless the caller did: Zig (ZIG, else PATH) through
// zig-wrapper.rs, compiled into target/zig-wrapper with zig-mingw-shims.o (windowsGnullvmEnv). llvm-nm comes from
// LLVM_NM, else PATH; llvm-strip, which drops each archive's debug info, from LLVM_STRIP, else beside LLVM_NM, else PATH.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { remapRustflags } from "./rust-remap.mjs";

const hostRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(hostRoot, "../..");

export const HOST_SETS = {
  full: { features: null, file: "libscriptc_host.a", services: ["window", "gpu", "audio", "net", "rtc"] },
  ui: { features: ["default-entry", "window", "net"], file: "libscriptc_host_ui.a", services: ["window", "gpu", "net"] },
  headless: { features: ["default-entry", "net"], file: "libscriptc_host_headless.a", services: ["net"] },
  offline: { features: ["default-entry"], file: "libscriptc_host_offline.a", services: [] },
  wasm: { features: ["default-entry", "webrtc", "window", "audio", "net", "gpu", "wasm"], file: "libscriptc_host_wasm.a", services: ["window", "gpu", "audio", "net", "rtc", "wasm"] },
  "wasm-jit": { features: ["default-entry", "webrtc", "window", "audio", "net", "gpu", "wasm-jit"], file: "libscriptc_host_wasm_jit.a", services: ["window", "gpu", "audio", "net", "rtc", "wasm", "wasm-jit"] },
};

/** The Electron host's archives, by the name `--sets` gives (`electron` builds three), each a feature set of
 * scriptc-electron-host. The manifest's `electron.archives` keys: host, wasm, net, wasm-jit. */
export const ELECTRON_SETS = {
  electron: [
    { key: "wasm", features: ["wasm"], file: "libscriptc_electron_host_wasm.a" },
    { key: "net", features: ["net", "wasm"], file: "libscriptc_electron_host_net.a" },
    { key: "host", features: [], file: "libscriptc_electron_host.a" },
  ],
  "electron-wasm-jit": [{ key: "wasm-jit", features: ["wasm-jit", "net"], file: "libscriptc_electron_host_wasm_jit.a" }],
};

/** The sets a target's pack ships by default. */
export function defaultSets(target) {
  if (target.includes("android")) return ["full", "ui"];
  if (target.includes("linux")) return ["full", "headless", "offline", "wasm", "wasm-jit"];
  return ["full", "ui", "headless", "offline", "wasm", "wasm-jit"];
}

/** cargo's feature arguments for a set. */
export function setFeatureArgs(name) {
  const set = HOST_SETS[name];
  if (set === undefined) throw new Error(`unknown host set ${name} (known: ${Object.keys(HOST_SETS).join(", ")})`);
  return set.features === null ? [] : ["--no-default-features", "--features", set.features.join(",")];
}

/** The libraries of rustc's `note: native-static-libs: ...` line. */
export function parseNativeStaticLibs(output) {
  const line = output.split("\n").find((l) => l.includes("native-static-libs:"));
  if (line === undefined) throw new Error("rustc printed no native-static-libs line");
  return line.slice(line.indexOf("native-static-libs:") + "native-static-libs:".length).trim().split(/\s+/).filter(Boolean);
}

/** One linkArgs list for several archives: the first list as rustc printed it, then each later list's entries it
 * does not have yet, in their order. */
export function unionLinkArgs(lists) {
  const out = [...(lists[0] ?? [])];
  for (const list of lists.slice(1)) for (const arg of list) if (!out.includes(arg)) out.push(arg);
  return out;
}

function hostTriple() {
  const out = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
  return /^host: (\S+)$/m.exec(out)[1];
}

function hostAbi() {
  const header = readFileSync(join(repoRoot, "packages/runtime/src/scr_host_island.h"), "utf8");
  const m = /^#define SCR_HOST_ABI (\d+)$/m.exec(header);
  if (m === null) throw new Error("scr_host_island.h defines no SCR_HOST_ABI");
  return Number(m[1]);
}

/** llvm-strip: LLVM_STRIP, else the one beside LLVM_NM, else PATH's. */
function llvmStrip() {
  if (process.env.LLVM_STRIP) return process.env.LLVM_STRIP;
  const nm = process.env.LLVM_NM;
  if (nm !== undefined && /llvm-nm(\.exe)?$/.test(nm)) {
    const strip = nm.replace(/llvm-nm(\.exe)?$/, "llvm-strip$1");
    if (existsSync(strip)) return strip;
  }
  return "llvm-strip";
}

/** Drops an archive's debug info in place (llvm-strip --strip-debug): its DWARF names the build's sources and is most
 * of its size (a macOS full set: about 500 MB with it, about 115 MB without), and nothing that links it reads it. The
 * build keeps its debug info in target/, so cargo's cache is the one build-electron-host.mjs uses. */
export function stripDebug(archive) {
  execFileSync(llvmStrip(), ["--strip-debug", archive], { stdio: ["ignore", "inherit", "inherit"] });
}

/** The archive's defined text symbols (llvm-nm --defined-only). */
function definedText(archive) {
  const out = execFileSync(process.env.LLVM_NM ?? "llvm-nm", ["--defined-only", archive], {
    encoding: "utf8",
    maxBuffer: 1 << 30,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const names = new Set();
  for (const line of out.split("\n")) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 3 && parts[1] === "T") names.add(parts[2]);
  }
  return names;
}

function cargo(args, env) {
  execFileSync("cargo", args, { cwd: hostRoot, env, stdio: ["ignore", "inherit", "inherit"] });
}

export const WINDOWS_GNULLVM = "x86_64-pc-windows-gnullvm";

/** The environment cargo needs to build for x86_64-pc-windows-gnullvm with Zig: the wrappers (zig-wrapper.rs, as
 * zig-cc, zig-c++ and zig-ar) as the target's CC, CXX, AR and linker, and zig-mingw-shims.o for a dependency's own
 * link. Both are built into `tools` when their source is newer. A caller's CC_x86_64_pc_windows_gnullvm wins. */
export function windowsGnullvmEnv(env = process.env, tools = join(hostRoot, "target", "zig-wrapper")) {
  const t = WINDOWS_GNULLVM.replaceAll("-", "_");
  if (env[`CC_${t}`]) return env;
  const zig = env.ZIG ?? "zig";
  const exe = process.platform === "win32" ? ".exe" : "";
  const wrapper = (tool) => join(tools, `zig-${tool}${exe}`);
  const newer = (out, source) => !existsSync(out) || statSync(out).mtimeMs < statSync(source).mtimeMs;
  mkdirSync(tools, { recursive: true });
  const wrapperSource = join(hostRoot, "scripts", "zig-wrapper.rs");
  if (newer(wrapper("cc"), wrapperSource)) {
    execFileSync("rustc", ["-O", "--edition", "2024", wrapperSource, "-o", wrapper("cc")], { stdio: "inherit" });
    for (const tool of ["c++", "ar"]) copyFileSync(wrapper("cc"), wrapper(tool));
  }
  const shimsSource = join(hostRoot, "scripts", "zig-mingw-shims.c");
  const shims = join(tools, "zig-mingw-shims.o");
  if (newer(shims, shimsSource)) {
    execFileSync(zig, ["cc", "-target", "x86_64-windows-gnu", "-O2", "-fno-builtin", "-c", shimsSource, "-o", shims], { stdio: "inherit" });
  }
  return {
    ...env,
    ZIG_WRAPPER_ZIG: zig,
    ZIG_WRAPPER_TARGET: "x86_64-windows-gnu",
    ZIG_WRAPPER_LINK_EXTRA: shims,
    [`CC_${t}`]: wrapper("cc"),
    [`CXX_${t}`]: wrapper("c++"),
    [`AR_${t}`]: wrapper("ar"),
    [`CARGO_TARGET_${t.toUpperCase()}_LINKER`]: wrapper("cc"),
  };
}

function main() {
  const { values } = parseArgs({
    options: { out: { type: "string" }, target: { type: "string" }, sets: { type: "string" }, small: { type: "boolean" } },
  });
  if (values.out === undefined) throw new Error("--out <dir> is required");
  const target = values.target ?? hostTriple();
  const native = target === hostTriple();
  const named = values.sets === undefined ? defaultSets(target) : values.sets.split(",").map((s) => s.trim()).filter(Boolean);
  const electronSets = named.filter((s) => s in ELECTRON_SETS);
  const sets = named.filter((s) => !(s in ELECTRON_SETS));
  if (!sets.includes("full")) throw new Error("a host pack needs the full set: the one a program the compiler cannot read takes");
  const out = resolve(values.out);
  const profile = values.small === true ? "small" : "release";
  // The archives ship to other machines: their source paths are remapped (rust-remap.mjs).
  const env = remapRustflags(target === WINDOWS_GNULLVM ? windowsGnullvmEnv() : process.env);
  mkdirSync(join(out, "artifacts"), { recursive: true });
  const built = [];
  for (const name of sets) {
    const features = setFeatureArgs(name);
    // The build machine's own target builds without --target, into target/release (where the host-island lane looks) or target/small.
    const common = ["--profile", profile, "--locked", "-p", "scriptc-host", ...(native ? [] : ["--target", target]), ...features];
    cargo(["build", ...common], env);
    // The link libraries: rustc prints them (on cargo's stderr) for a staticlib crate type only.
    const printed = spawnSync(
      "cargo",
      ["rustc", ...common, "--lib", "--crate-type", "staticlib", "--", "--print=native-static-libs"],
      { cwd: hostRoot, env, encoding: "utf8", maxBuffer: 1 << 26 },
    );
    if (printed.status !== 0) throw new Error(`cargo rustc failed for the ${name} set:\n${printed.stderr}`);
    const libs = parseNativeStaticLibs(`${printed.stdout}\n${printed.stderr}`);
    const archive = join(out, "artifacts", HOST_SETS[name].file);
    copyFileSync(join(hostRoot, "target", ...(native ? [] : [target]), profile, "libscriptc_host.a"), archive);
    stripDebug(archive);
    const symbols = definedText(archive);
    // Mach-O names carry a leading underscore (_scr_host_ops).
    if (!symbols.has("scr_host_ops") && !symbols.has("_scr_host_ops")) throw new Error(`${HOST_SETS[name].file} does not define scr_host_ops`);
    built.push({ name, archive, libs, symbols });
  }
  // The Electron host's archives: one crate, several feature sets, one output name (copied out after each build).
  const electron = [];
  for (const name of electronSets) {
    for (const e of ELECTRON_SETS[name]) {
      const features = e.features.length > 0 ? ["--features", e.features.join(",")] : [];
      const common = ["--profile", profile, "--locked", "-p", "scriptc-electron-host", ...(native ? [] : ["--target", target]), ...features];
      cargo(["build", ...common], env);
      const printed = spawnSync(
        "cargo",
        ["rustc", ...common, "--lib", "--crate-type", "staticlib", "--", "--print=native-static-libs"],
        { cwd: hostRoot, env, encoding: "utf8", maxBuffer: 1 << 26 },
      );
      if (printed.status !== 0) throw new Error(`cargo rustc failed for the Electron host (${e.key}):\n${printed.stderr}`);
      const archive = join(out, "artifacts", e.file);
      copyFileSync(join(hostRoot, "target", ...(native ? [] : [target]), profile, "libscriptc_electron_host.a"), archive);
      stripDebug(archive);
      const symbols = definedText(archive);
      if (!symbols.has("scr_host_ops") && !symbols.has("_scr_host_ops")) throw new Error(`${e.file} does not define scr_host_ops`);
      electron.push({ key: e.key, archive, file: e.file, libs: parseNativeStaticLibs(`${printed.stdout}\n${printed.stderr}`) });
    }
  }
  // The precompiler, beside an Electron archive with WebAssembly: an app's .wasm files need no checkout to precompile.
  let precompiler;
  if (electron.some((e) => e.key === "wasm" || e.key === "wasm-jit")) {
    const exe = target.includes("windows") ? ".exe" : "";
    cargo(["build", "--release", "--locked", "-p", "scriptc-wasm", "--features", "jit", "--bin", "scriptc-wasm-aot", ...(native ? [] : ["--target", target])], env);
    const file = join(out, "bin", `scriptc-wasm-aot${exe}`);
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(join(hostRoot, "target", ...(native ? [] : [target]), "release", `scriptc-wasm-aot${exe}`), file);
    stripDebug(file);
    precompiler = { path: `bin/scriptc-wasm-aot${exe}`, sha256: createHash("sha256").update(readFileSync(file)).digest("hex") };
  }
  const exports = target.includes("android")
    ? [...built[0].symbols].filter((s) => s === "JNI_OnLoad" || s.startsWith("Java_")).sort()
    : [];
  for (const b of built) {
    const missing = exports.filter((s) => !b.symbols.has(s));
    if (missing.length > 0) throw new Error(`${HOST_SETS[b.name].file} lacks the entry points ${missing.join(", ")}`);
  }
  const packSets = {};
  for (const b of built) {
    packSets[b.name] = {
      path: `artifacts/${HOST_SETS[b.name].file}`,
      sha256: createHash("sha256").update(readFileSync(b.archive)).digest("hex"),
      services: HOST_SETS[b.name].services,
    };
  }
  const manifest = {
    schema: "scriptw.host-pack.v2",
    abi: hostAbi(),
    target,
    sets: packSets,
    linkArgs: unionLinkArgs(built.map((b) => b.libs)),
    ...(exports.length > 0 ? { exports } : {}),
    // project-gen --electron --native's host (electron-native.ts): its archives and their own link arguments.
    ...(electron.length > 0
      ? {
          electron: {
            archives: Object.fromEntries(electron.map((e) => [e.key, { path: `artifacts/${e.file}`, sha256: createHash("sha256").update(readFileSync(e.archive)).digest("hex") }])),
            linkArgs: unionLinkArgs(electron.map((e) => e.libs)),
            ...(precompiler ? { precompiler } : {}),
          },
        }
      : {}),
  };
  writeFileSync(join(out, "host-pack.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const b of built) process.stdout.write(`${b.name}: ${b.archive} (${b.libs.join(" ")})\n`);
  for (const e of electron) process.stdout.write(`electron ${e.key}: ${e.archive} (${e.libs.join(" ")})\n`);
  if (precompiler) process.stdout.write(`electron precompiler: ${join(out, precompiler.path)}\n`);
  process.stdout.write(`wrote ${join(out, "host-pack.json")}\n`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
