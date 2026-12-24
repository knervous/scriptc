#!/usr/bin/env node
// The command line: compile TypeScript or JavaScript to a WasmGC module, or compile and run one under this Node.
import fs from "node:fs";
import module from "node:module";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { format } from "node:util";
import {
  NATIVE_PLATFORMS,
  buildMachinePlatform,
  missingCompanionMessage,
  missingCompanions,
  parseNativeTarget,
  requiredCompanions,
} from "./native.mjs";
import { compile, formatDiagnostic, projectGenCheck } from "../lib/compile.mjs";
import { compilerDist, compilerPackage, fromCheckout } from "../lib/compiler-dist.mjs";
import { unsupportedRuntimeMessage } from "../lib/runtime-check.mjs";

const USAGE = `usage:
  scriptw build <entry.ts> [-o <out>] [--target wasmgc | native | native:<platform>] [--release]
                [--browser] [--no-fast-math] [--no-host-math] [--conditions <list>]
                [--compile-packages <list>] [--native-any | --no-native-any]
                [--intrinsics <file>]
                [--capabilities <list>] [--targets <list>]
                [--explain-capabilities] [--profile <project-gen out>] [--partial]
                [--skip-project-gen | --check-project-gen]
                [--ffi <manifest.json>] [--link <link.json>] [--split record | <recording.json>,...]
                [--prove-split]
                [--host auto|<set>|quickjs] [--host-features <list>] [--explain-host] [--host-lib <archive>]
                [--wasm-jit] [--small]
  scriptw run <entry.ts | module.wasm> [--target wasmgc | native] [--release] [--browser] ...
  scriptw migrate <entry.ts | package> [--level exact | assume] [--rules <list>] [--compile-packages <list>] [--write]
                  [--measure] [--browser] [--native-any | --no-native-any]
  scriptw project-gen [<entry> | <package>] [--config <file>] [--out <dir>] [--deps separate | inline | exclude]
                  [--include <paths>] [--exclude <paths>] [--page <html>] [--budget <ms>] [--seed <n>]
                  [--compile-packages <list>] [--native-any | --no-native-any]
                  [--browser auto | pinned | <path>] [--force] [--headed]
                  [--report [write]] [--migrate exact | assume] [--apply none | overlay | write] [--allow-dirty]
                  [--types npm | installed | off] [--no-partial] [--dry-run] [--linked <file>] [--scope <file>]
                  [--ui [--port <n>] [--no-open]]
  scriptw project-gen --electron [<app dir>] [--config <file>] [--out <dir>] [--main <source>]
                  [--electron-version <major>] [--compile-packages <list>] [--host-modules <list>] [--no-partial]
                  [--native [--host-lib <archive>] [--host-link-args <args>] [--name <executable>] [--wasm-jit]
                            [--bundle [--no-strip] [--icon <file>] [--sign-identity <identity> [--entitlements <plist>]]]
                            [--package-workers <list>] [--small] [--record] [--profile <dir>]
                            [--migrate exact | assume | --no-migrate]]
  scriptw prove-split <whole.wasm> <first.wasm>
  scriptw install-browser [--shell] [--version <v>] [--dry-run]

project-gen: run the program and write what it saw: a record build of it, explored in the installed Chrome (or
  SCRIPTW_CHROME) until coverage stops growing, then per site the type it always saw. Writes <out>/profile.json (the
  program), <out>/deps/<package>.json (each node_modules package, with --deps separate, the default; inline puts them
  in profile.json, exclude drops them), report.json and the manifest project-gen.json. The config file (default
  scriptw.project-gen.json in the working directory, when present) holds the same settings; flags override it. A run
  whose config and inputs are unchanged does nothing (--force runs anyway). Build with it: build --profile <out>.
  The browser: SCRIPTW_CHROME, else an installed Chrome, Chromium, Edge or Brave of version 137 or later, else one from
  install-browser; --browser pinned uses only that one, so every machine explores in the same browser.

project-gen as a migration assistant, toward strict TypeScript: --report writes <out>/report.html (what the run did
  and found, the gaps left, and what typed edits gain and cost, each number measured) and opens it in the default
  browser (--report write only writes it). --migrate exact|assume picks the level of the typed edits (exact by
  default). --apply overlay writes typed copies of the changed modules into <out>/src/, which build --profile <out>
  reads in place of each source while that source is unchanged; --apply write writes the edits into the sources
  themselves and <out>/applied.patch, refusing files with uncommitted changes unless --allow-dirty. The record build is
  a partial build: code the compiler refuses is fenced (it throws if reached) and the rest is explored and profiled;
  the fences are in report.json, and an overlay keeps them. --no-partial fails the run on the first refusal instead.

project-gen and migrate on a package: the name of an installed package, or a directory with a package.json. The tools
  generate a program for it in .scriptw/packages/<name>, with its dependencies compiled in. project-gen runs the
  package's README and @example code, then calls its exports and the methods of what they return until coverage stops
  growing. Nothing is written into the package.

project-gen and published types: for each package compiled in, project-gen reads the types it publishes (its own, or its
  @types package) and compares them with what the run saw; <out>/types.json has the result. An @types package that is
  not installed is looked up on npm by the package's name and kept in the build cache, never in node_modules. Packages
  marked private, or published to another registry, are not looked up. --types installed stays off the network, and
  --types off skips the step. With --migrate assume, the types become edits to the packages' overlay.

project-gen on a part of a program: --include and --exclude (path prefixes from the project's root, comma-separated:
  src/ui/ for a folder, src/main.ts for a file) are the part a run works on. The whole program is still built and run;
  only the part's sites are written, only its files get typed edits or copies, and the edits are kept when they lower
  its dynamic sites with none more elsewhere. report.html has the program's files as a tree with a checkbox on each file
  and folder: it writes the --include for what is checked, and a scope file, scriptw.scope.json ({ "include": [...],
  "exclude": [...] }), which --scope <file> reads. --include and --exclude given as flags win over the file's.
project-gen --ui: project-gen as an app in the browser, served on 127.0.0.1 (--port, else a free one) until you stop
  it: choose the program (an entry, or a linked app) and the run's options, check it (the dry run: every file with its
  untyped functions, dynamic sites and refusals, as a tree with a checkbox on every file and folder), pick the part to
  work on, run it with its log live, and review the result: what was measured, each typed copy beside its source,
  files dropped from the overlay, the overlay checked again. The other flags and the config file fill its first step.
  The address carries a token for this session; --no-open prints it without opening a browser.
project-gen --dry-run: lower the program once and print what project-gen would work on: the code the compiler refuses,
  the functions without types, and the dynamic sites, the program's own apart from those of the code the compiler
  generates. No browser runs and nothing is written.
project-gen on a linked app (--linked <file>, or "linked" in the config file): an app that ships as several WasmGC
  pieces linked over one memory (docs/linking.md). The file names the shared FFI manifest ("ffi"), "ffiModule",
  "memory" and "allocator", and the "pieces", each with its "name" (its link namespace), "entry", "exports" and link
  "manifests" (FFI manifests whose "imports" say which piece's export each function is), and optionally "frame" (an
  export to call once per animation frame) and "compile"; paths are relative to the file. Every piece compiles with its
  link options: --dry-run reports each one, and a run starts them together on its page, over the "core" wasm module
  when one is named, else over a memory and allocator of the page's own, function imports nothing supplies answering
  0 (report.json lists them).
build and run make the same check when they are not given --profile, and warn past a limit: 50 or more untyped
  functions that are at least half of them, or 10 or more refused places. The build goes on. --skip-project-gen, given
  once, stops the check for this program (remembered in the build cache, and said on each build);
  --check-project-gen brings it back.

project-gen --electron: an Electron app whose own code ships compiled. Every layer (the main process, its
  utilityProcess.fork and worker_threads targets, each BrowserWindow's preload and each loadFile page's scripts, found
  from the main process's source, or the config's "layers") compiles to a WasmGC module, and <out> (default
  <app>/.scriptw/electron) is the app to package: a generic loader where the app expects each layer's script (it names
  no app code), the modules, the host runtime, the pages and a package.json. <out>/scriptw-electron.json lists what is
  left as JavaScript: the loaders, the host runtime, and npm packages a layer imports and does not compile in
  (--compile-packages compiles them in; --host-modules leaves more to Node's require). The main process's source
  defaults to package.json's main when it is TypeScript, else src/main.ts, src/main/index.ts or electron/main.ts; the
  Electron major to the app's installed electron. In a config file the settings sit under "electron".
  --native: the whole app compiles instead into one native executable on scriptw's own host (the LLVM backend and the
  native Electron host, scriptc-electron-host): no Electron, Chromium or Node at run time, and each window's page on
  the host's Blitz document. <out> (default <app>/.scriptw/electron-native) holds the executable, the pages and
  scriptw-electron.json. --host-lib names the host archive (default SCRIPTW_ELECTRON_HOST_LIB, else a checkout's
  native/host release build); --host-link-args its link arguments (default on macOS: the frameworks it needs).
  The build is a partial build: a construct the compiler refuses is fenced where it is written (it throws if it runs),
  the log names each fence and the report lists them; --no-partial (config "partial": false) fails on the first.
  --wasm-jit (config "wasmJit": true): an app that reaches WebAssembly links the host with wasmtime's JIT (about 8 MB
  more), so modules made or downloaded at run time compile; by default only modules precompiled at build time run.
  --bundle (config "bundle": true; macOS): <out>/<productName>.app instead of a bare executable, with an Info.plist
  from package.json, the icon (--icon, else electron-builder's build.mac.icon or build.icon) and an ad-hoc signature
  (--sign-identity names a Developer ID identity: hardened runtime and a timestamp, ready to notarize, with
  --entitlements a plist of entitlements for that signature). The bundled executable is stripped and a copy with its
  symbols stays beside the bundle; --no-strip (config "strip": false) leaves them in.
  --package-workers (config "packageWorkers"): the workers packages start themselves that the app uses, by file name
  without the extension; the report lists the ones left out.
  --small (config "compile": { "smallCode": true }): a smaller executable, with slower hot loops. It links the host
  that build-electron-host.mjs --small builds, when there is one.
  --record: builds the app with a counter per function, opens it for you to use and quit, and writes which functions
  are hot into <app>/.scriptw/gen/profile.json (or --profile's directory). A later build with --profile <dir> compiles
  the others for size. A config's "record": { "sessions": [{ "env", "args", "ms" }] } runs the app by itself.
  --migrate (config "migrate"): the migration rules run first on every native build, "exact" by default (only edits
  that change no behavior), "assume" adding the ones that rest on a stated assumption; the edits apply to the build's
  copy, never the app's files, and <out>/migrate.json lists them. --no-migrate (config "migrate": false) builds the
  source as written.
  What an app gives up natively is in docs/electron-native.md.

install-browser: download Chrome for Testing for this platform (Stable, or --version) into ~/.cache/scriptw/browsers
  (SCRIPTW_BROWSER_CACHE) and pin it for project-gen. --shell: chrome-headless-shell (smaller and quicker to start; for
  pages that need no GPU). --dry-run: print what it would download, and its size.

migrate: run the migration rules over the program's own sources (not node_modules) and print each edit: source
  shapes the compiler refuses or compiles slowly, rewritten into the shapes it compiles well. Every edit is
  type-checked first, and one that brings a new error is not applied (an assume edit falls back to its exact form).
  --level exact (the default) only edits that keep the program's meaning; --level assume also edits that keep it under
  an assumption each one names, and may tighten static types. --write writes the kept edits into the files.
  --measure also compiles the program before and after the edits and prints the compiler's refusals and dynamic
  sites (values the module handles dynamically), which is what the edits are for. The program is checked as a build
  with the same --browser, --compile-packages and --native-any checks it; one that uses the DOM is read as a page
  program without being told. The errors it had before any edit are listed by kind.
--migrate exact|assume (build, run): apply the same edits to what the compiler reads, the files untouched;
  <out.wasm>.migrate.json lists the edits applied and not.
--partial (build, run): a partial build. Code the compiler refuses is fenced, not fatal: the smallest function,
  method or top-level declaration holding each refusal throws an error naming it when reached, and the rest compiles.
  Each fence is printed; <out.wasm>.partial.json lists them. The files are untouched.
--target wasmgc (the default): build writes <out.wasm> and its host sidecar <out.wasm.host.json>.
--ffi <manifest.json>: an FFI manifest binding functions the program declares (declare function f(...)) to C
  functions. Natively they are direct calls into the archives the manifest lists. On wasmgc they are imports from
  the module --link names (its ffiModule), and the manifest's libraries are not read, so one manifest serves both.
--link <link.json> (wasmgc): link the module with another wasm module (C, Rust, or compiled TypeScript) in one
  memory: where FFI imports come from (ffiModule, imports), the memory to import (memory) and the allocator that
  owns it (allocator), plus namespace, exports and promising. Load the result with instantiateLinked
  (scriptw/host); run does not load linked modules. See docs/linking.md for the contract and who owns what.
--split record (wasmgc): build a module that records which functions run. Use the page, then save what
  program.recording() returns (in the browser's console: copy(JSON.stringify(program.recording()))) as a JSON file.
--split <recording.json>,... (wasmgc): split the module by such recordings. <out.wasm> holds what the first one ran, so
  a page starts after a smaller download; the rest goes into <out>.cold.<hash>.wasm files beside it, first what each
  further recording adds, then everything else. loadWasmGc (scriptw/host) loads them after the page has started, or on
  the spot when the program calls into one earlier. An old or incomplete recording costs time, never correctness.
  <out.wasm>.split.json says what went where.
--prove-split (wasmgc, with --split <recording.json>): prove that the files together are the module built whole, before
  they are written, or fail the build (SC3030) with the reason. The checker is a program of its own (wasmshake's
  verify-parts) and shares no code with the split.
prove-split: the same proof for files that exist. <whole.wasm> is the same build without --split, <first.wasm> the
  split build's first file, with the others beside it. Exits 0 when proven, 1 with the reason when not.
--conditions <list> (wasmgc): package export conditions to add to wasmgc, types, import and default,
  comma-separated (for example dom-stream).
--compile-packages <list> (wasmgc): npm packages to compile into the module, comma-separated: their JavaScript
  is compiled with the program rather than loaded as npm JavaScript. A package the compiler cannot take this way
  either stays npm JavaScript (the build says so) or stops the build with its diagnostics. With --browser, the
  program's \`any\` values are then compiled values, as the packages' are; --no-native-any keeps them page values.
  A package that publishes no types is read untyped where the types inferred from its JavaScript refuse the program.
--native-any (wasmgc, with --browser): compiled \`any\` values without --compile-packages, for a program with plain
  JavaScript files. Unless the project sets checkJs, type errors in those files do not stop the build;
  a place whose values do not fit their types throws if it runs.
--intrinsics <file> (wasmgc): an intrinsics manifest (JSON) whose substitutions replace functions of compiled-in
  packages with intrinsic kernels. Each entry names the package, a version range, the module, the export or
  Class.prototype.method, the replacement (<module>#<export>), the original's body hash, and the inputs a
  build-time equivalence check runs both on under Node; a mismatch stops the build, and a changed library or a
  version outside the range leaves its function as it is, with a warning.
--capabilities <list> (wasmgc): auto (the default), baseline or compat, and/or eh=exnref|legacy,
  views=resizable|fixed[:<MiB>], [-]relaxed-simd, threads=off|shared, [-]jspi. auto builds one compat
  variant (<out>.compat.wasm, listed in <out.wasm>.variants.json) only when a target needs it.
  threads=shared builds a module for worker threads: it imports a shared env.memory, and the entry's exported
  functions are the calls each thread's instance answers. startWasmGcThreads (scriptw/host) runs it on N
  workers, Node worker_threads or a cross-origin-isolated page's module Workers; run runs its top level on one
  thread. threads=auto (with a single-threaded variant) is not available yet.
--targets <list> (wasmgc): the engines to support, default chrome>=137,firefox>=134,safari>=26.2,node>=24.15.
--explain-capabilities: print the resolved capabilities and why.
--target native: a native executable for this machine. native:<platform> cross-builds for one of
  ${Object.keys(NATIVE_PLATFORMS).join(", ")}; android-arm64 writes <out>/libmain.so.
--small: a native release build with the program's functions compiled for size. A large untyped program is about a quarter
  smaller, and its hot loops about a quarter slower. With --profile <dir> that has counted functions, the hot ones stay fast.
  Where clang finds lld, functions with the same code become one, so a native crash report may name another of them.
--browser: a page program (DOM, timers, host: modules) for a web page to load with scriptw/host; natively it
  links the host island and a host. run --browser runs one under Node, which has no DOM.
--no-fast-math (wasmgc): keep Math.sin and Math.cos exact. By default they are the module's fast routines, within
  2 ulp of the exact result, which also run two at a time in SIMD lanes inside number loops.
--no-host-math (wasmgc, with --browser): compute Math.sin, Math.cos and Math.tan in the module (the same double on
  every engine) instead of calling the page's own (the default: the page's bits, the same cost at any argument).
  With fast math on, this applies to Math.tan alone.
--host auto (the default): the host pack's smallest set holding the services the program reaches (window,
  gpu, audio, net, rtc; every service when it reads globals by a computed name). --host <set> names one: full
  (generic), ui, headless, offline. --host quickjs links the engine island instead.
--host-features <list>: with auto, services to add (audio) or remove (-rtc), comma-separated.
--explain-host: print the chosen set and why. --host-lib <archive>: your own scr_host_ops() instead of the pack.
--wasm-jit: a program that reaches WebAssembly takes the pack's wasm-jit set (wasmtime's JIT) instead of wasm, so
  modules no precompiled file matches compile at run time.
run compiles to a temporary directory (or loads a built module) and runs it here.
scriptw --version prints the package and compiler versions and the source commit.`;

// Node's on-disk compile cache (its default directory under the OS temp directory): the compiler is several hundred
// modules, and a cached start skips compiling them again. NODE_DISABLE_COMPILE_CACHE=1 turns it off.
module.enableCompileCache?.();

/** USAGE's lines for project-gen --electron (its usage lines, then its paragraph), for project-gen --electron --help. */
function electronUsage() {
  const lines = USAGE.split("\n");
  const first = lines.findIndex((l) => l.startsWith("  scriptw project-gen --electron"));
  let last = first + 1;
  while (last < lines.length && lines[last].startsWith("    ")) last++;
  const paragraph = USAGE.slice(USAGE.indexOf("\nproject-gen --electron:") + 1).split("\n\n")[0];
  return ["usage:", ...lines.slice(first, last), "", paragraph].join("\n");
}

/** What a split's proof compared. */
function provenText(proof) {
  return `${proof.functions} functions the same${proof.unreached ? `, ${proof.unreached} that nothing leads to left aside` : ""}`;
}

const argv = process.argv.slice(2);
const command = argv.shift();
if (command === "--version" || command === "-v") {
  const read = (rel) => { try { return JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), "utf8")); } catch { return null; } };
  const pkg = read("../package.json");
  // assemble.mjs stamps build-info.json into the package.
  const info = read("../build-info.json");
  const compilerVersion = info?.compiler ?? read(new URL("package.json", compilerPackage))?.version ?? "unknown";
  console.log(`scriptw ${pkg.version}`);
  console.log(`compiler ${compilerVersion}`);
  if (info?.typescript) console.log(`typescript ${info.typescript}`);
  // A source checkout's commit is its HEAD (the published package stamps its own).
  const head = () => { const r = spawnSync("git", ["-C", fileURLToPath(new URL("../..", compilerPackage)), "rev-parse", "--short=10", "HEAD"], { encoding: "utf8" }); return r.status === 0 ? `${r.stdout.trim()} (source checkout)` : null; };
  console.log(`commit ${info?.commit ?? (fromCheckout ? head() : null) ?? "unknown"}`);
  process.exit(0);
}
// --help (or -h) with a command prints its usage on stdout and exits 0: `project-gen --electron --help` the Electron
// generator's own lines and paragraph, any other command the whole usage. No command takes -h for itself.
if (command !== undefined && (argv.includes("--help") || argv.includes("-h"))) {
  console.log(command === "project-gen" && argv.includes("--electron") ? electronUsage() : USAGE);
  process.exit(0);
}
if (command === "migrate") {
  const { migrate } = await import("../lib/compile.mjs");
  let entry, level = "exact", rules, packages, write = false, measure = false, browserBuild, nativeAny;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--level") level = argv[++i];
    else if (a === "--rules") rules = argv[++i].split(",").filter(Boolean);
    else if (a === "--compile-packages") packages = argv[++i].split(",").filter(Boolean);
    else if (a === "--write") write = true;
    else if (a === "--measure") measure = true;
    else if (a === "--browser") browserBuild = true;
    else if (a === "--native-any" || a === "--no-native-any") nativeAny = a === "--native-any";
    else if (!a.startsWith("-") && entry === undefined) entry = a;
    else { console.error(`scriptw: unknown migrate option ${a}\n${USAGE}`); process.exit(2); }
  }
  if (!entry || (level !== "exact" && level !== "assume")) { console.error(USAGE); process.exit(2); }
  const r = await migrate(entry, { level, ...(rules ? { rules } : {}), ...(packages ? { compilePackages: packages } : {}), write, measure, ...(browserBuild === undefined ? {} : { browser: browserBuild }), ...(nativeAny === undefined ? {} : { nativeAny }) });
  console.log(r.report);
  for (const f of r.written) console.error(`scriptw: wrote ${path.relative(process.cwd(), f)}`);
  process.exit(0);
}
if (command === "project-gen" && argv.includes("--electron")) {
  const { electronGen, electronNativeGen } = await import("../lib/compile.mjs");
  let configPath, native = false;
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--electron") continue;
    if (a === "--native") native = true;
    else if (a === "--host-lib") flags.hostLib = argv[++i];
    else if (a === "--wasm-jit") flags.wasmJit = true;
    else if (a === "--bundle") flags.bundle = true;
    else if (a === "--small") (flags.compile ??= {}).smallCode = true;
    else if (a === "--record") flags.record = true;
    else if (a === "--profile") flags.profile = path.resolve(argv[++i]);
    else if (a === "--package-workers") flags.packageWorkers = argv[++i].split(",").filter(Boolean);
    else if (a === "--icon") flags.icon = path.resolve(argv[++i]);
    else if (a === "--sign-identity") flags.signIdentity = argv[++i];
    else if (a === "--no-strip") flags.strip = false;
    else if (a === "--entitlements") flags.entitlements = path.resolve(argv[++i]);
    else if (a === "--host-link-args") flags.hostLinkArgs = argv[++i].split(/\s+/).filter(Boolean);
    else if (a === "--name") flags.name = argv[++i];
    else if (a === "--config") configPath = argv[++i];
    else if (a === "--out") flags.out = argv[++i];
    else if (a === "--main") flags.main = argv[++i];
    else if (a === "--electron-version") flags.electron = Number(argv[++i]);
    else if (a === "--compile-packages") (flags.compile ??= {}).compilePackages = argv[++i].split(",").filter(Boolean);
    else if (a === "--host-modules") flags.hostModules = argv[++i].split(",").filter(Boolean);
    else if (a === "--no-partial") flags.partial = false;
    else if (a === "--migrate") {
      const level = argv[++i];
      if (level !== "exact" && level !== "assume") { console.error(`scriptw: --migrate takes exact or assume\n${USAGE}`); process.exit(2); }
      flags.migrate = level;
    }
    else if (a === "--no-migrate") flags.migrate = false;
    else if (!a.startsWith("-") && flags.app === undefined) flags.app = a;
    else { console.error(`scriptw: unknown project-gen --electron option ${a}\n${USAGE}`); process.exit(2); }
  }
  if (flags.electron !== undefined && !(Number.isInteger(flags.electron) && flags.electron > 0)) { console.error(`scriptw: --electron-version takes a major version\n${USAGE}`); process.exit(2); }
  const file = configPath ?? (fs.existsSync("scriptw.project-gen.json") ? "scriptw.project-gen.json" : undefined);
  const fromFile = (file ? JSON.parse(fs.readFileSync(file, "utf8")).electron : undefined) ?? {};
  // Paths in a config file are relative to the file; a layer's paths are relative to the app.
  const base = file ? path.dirname(path.resolve(file)) : process.cwd();
  for (const k of ["app", "out"]) if (typeof fromFile[k] === "string") fromFile[k] = path.resolve(base, fromFile[k]);
  const config = { app: ".", ...fromFile, ...flags, compile: { ...fromFile.compile, ...flags.compile } };
  if (typeof fromFile.main === "string" && flags.main === undefined) config.main = path.resolve(path.resolve(base, config.app), fromFile.main);
  if (!native && (flags.hostLib !== undefined || flags.hostLinkArgs !== undefined || flags.name !== undefined || flags.wasmJit !== undefined || flags.bundle !== undefined || flags.strip !== undefined || flags.migrate !== undefined || flags.record !== undefined || flags.profile !== undefined || flags.packageWorkers !== undefined || flags.icon !== undefined || flags.signIdentity !== undefined || flags.entitlements !== undefined)) { console.error(`scriptw: --host-lib, --host-link-args, --name, --wasm-jit, --bundle, --package-workers, --record, --profile, --icon, --sign-identity and --entitlements are --native options\n${USAGE}`); process.exit(2); }
  if (native && typeof config.hostLib === "string" && flags.hostLib === undefined) config.hostLib = path.resolve(base, config.hostLib);
  // A native build is a partial build unless --no-partial (config "partial": false) or the config's compile.partial says
  // otherwise, as the WasmGC lane's is: a construct the compiler refuses is fenced where it is written, not fatal.
  if (native && config.compile.partial === undefined) config.compile.partial = config.partial !== false;
  try { await (native ? electronNativeGen(config) : electronGen(config)); } catch (e) { console.error(`scriptw: ${e.message}`); process.exit(1); }
  process.exit(0);
}
if (command === "project-gen") {
  const { projectGen, projectGenDryRun, readLinked } = await import("../lib/compile.mjs");
  let configPath, linkedPath, scopePath, force = false, dryRun = false, ui = false, open = true, port;
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--config") configPath = argv[++i];
    else if (a === "--out") flags.out = argv[++i];
    else if (a === "--deps") flags.deps = argv[++i];
    else if (a === "--include") flags.include = argv[++i].split(",").filter(Boolean);
    else if (a === "--exclude") flags.exclude = argv[++i].split(",").filter(Boolean);
    else if (a === "--page") flags.page = argv[++i];
    else if (a === "--budget") (flags.explore ??= {}).budgetMs = Number(argv[++i]);
    else if (a === "--seed") (flags.explore ??= {}).seed = Number(argv[++i]);
    else if (a === "--headed") (flags.explore ??= {}).headed = true;
    else if (a === "--compile-packages") (flags.compile ??= {}).npmStatic = argv[++i].split(",").filter(Boolean);
    else if (a === "--native-any" || a === "--no-native-any") (flags.compile ??= {}).nativeAny = a === "--native-any";
    else if (a === "--browser") flags.browser = argv[++i];
    else if (a === "--force") force = true;
    else if (a === "--dry-run") dryRun = true;
    else if (a === "--no-partial") flags.partial = false;
    else if (a === "--types") flags.types = argv[++i];
    else if (a === "--migrate") flags.migrate = argv[++i];
    else if (a === "--report") flags.report = argv[i + 1] === "write" ? (i++, "write") : true;
    else if (a === "--no-report") flags.report = false;
    else if (a === "--apply") flags.apply = argv[++i];
    else if (a === "--allow-dirty") flags.allowDirty = true;
    else if (a === "--linked") linkedPath = argv[++i];
    else if (a === "--scope") scopePath = argv[++i];
    else if (a === "--ui") ui = true;
    else if (a === "--no-open") open = false;
    else if (a === "--port") port = Number(argv[++i]);
    else if (!a.startsWith("-") && flags.entry === undefined) flags.entry = a;
    else { console.error(`scriptw: unknown project-gen option ${a}\n${USAGE}`); process.exit(2); }
  }
  if (flags.deps !== undefined && !["separate", "inline", "exclude"].includes(flags.deps)) { console.error(`scriptw: --deps takes separate, inline or exclude\n${USAGE}`); process.exit(2); }
  if (flags.types !== undefined && !["npm", "installed", "off"].includes(flags.types)) { console.error(`scriptw: --types takes npm, installed or off\n${USAGE}`); process.exit(2); }
  if (flags.migrate !== undefined && !["exact", "assume"].includes(flags.migrate)) { console.error(`scriptw: --migrate takes exact or assume\n${USAGE}`); process.exit(2); }
  if (flags.apply !== undefined && !["none", "overlay", "write"].includes(flags.apply)) { console.error(`scriptw: --apply takes none, overlay or write\n${USAGE}`); process.exit(2); }
  const file = configPath ?? (fs.existsSync("scriptw.project-gen.json") ? "scriptw.project-gen.json" : undefined);
  const fromFile = file ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  // Paths in a config file are relative to the file.
  const base = file ? path.dirname(path.resolve(file)) : process.cwd();
  for (const k of ["entry", "out", "page"]) if (typeof fromFile[k] === "string") fromFile[k] = path.resolve(base, fromFile[k]);
  const config = { ...fromFile, ...flags, explore: { ...fromFile.explore, ...flags.explore }, compile: { ...fromFile.compile, ...flags.compile } };
  // A linked app: its paths are relative to the file that holds them (--linked's, or the config file's).
  try {
    if (linkedPath !== undefined) {
      let linked;
      try { linked = JSON.parse(fs.readFileSync(linkedPath, "utf8")); } catch (e) { throw new Error(`--linked: cannot read ${linkedPath}: ${e.message}`); }
      config.linked = await readLinked(linked, path.dirname(path.resolve(linkedPath)));
    }
    else if (fromFile.linked !== undefined) config.linked = await readLinked(fromFile.linked, base);
  } catch (e) { console.error(`scriptw: ${e.message}`); process.exit(2); }
  if (!config.entry && config.linked) config.entry = config.linked.pieces[0].entry;
  // A scope file (report.html's picker writes one): its include and exclude, unless the flags give their own.
  if (scopePath !== undefined) {
    let scope;
    try { scope = JSON.parse(fs.readFileSync(scopePath, "utf8")); } catch (e) { console.error(`scriptw: --scope: cannot read ${scopePath}: ${e.message}`); process.exit(2); }
    const list = (v, k) => { if (v === undefined) return undefined; if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) { console.error(`scriptw: --scope: "${k}" in ${scopePath} must be a list of path prefixes`); process.exit(2); } return v; };
    const include = list(scope?.include, "include"), exclude = list(scope?.exclude, "exclude");
    if (flags.include === undefined && include !== undefined) config.include = include;
    if (flags.exclude === undefined && exclude !== undefined) config.exclude = exclude;
  }
  if (ui) {
    // The app's first step, from the flags and the config file; paths shown from the working directory.
    const { projectGenUi } = await import("../lib/compile.mjs");
    const shown = (p) => { const r = path.relative(process.cwd(), p); return r && !r.startsWith("..") ? r : p; };
    const start = {
      mode: linkedPath !== undefined || config.linked ? "linked" : "entry",
      ...(config.entry && !config.linked ? { entry: shown(config.entry) } : {}),
      ...(linkedPath !== undefined ? { linkedFile: linkedPath } : config.linked ? { linkedText: JSON.stringify(config.linked, null, 1) } : {}),
      ...(config.compile.nativeAny !== undefined ? { nativeAny: config.compile.nativeAny } : {}),
      ...(config.compile.npmStatic?.length ? { compilePackages: config.compile.npmStatic } : {}),
      ...(config.out ? { out: shown(path.resolve(config.out)) } : {}),
      level: config.migrate ?? "exact",
      ...(config.explore?.budgetMs ? { budgetMs: config.explore.budgetMs } : {}),
      ...(config.types ? { types: config.types } : {}),
    };
    if (port !== undefined && !(Number.isInteger(port) && port > 0 && port < 65536)) { console.error("scriptw: --port takes a port number"); process.exit(2); }
    const app = await projectGenUi(start, { ...(config.include ? { include: config.include } : {}), ...(config.exclude ? { exclude: config.exclude } : {}) },
      { open, ...(port ? { port } : {}), log: (line) => console.error(line) });
    console.log(`project-gen: the app is at ${app.url}\n  (Ctrl-C stops it)`);
    process.on("SIGINT", () => { app.close().then(() => process.exit(0)); });
    await new Promise(() => {});
  }
  if (!config.entry) { console.error(`scriptw: project-gen needs an entry (an argument, or "entry" in the config)\n${USAGE}`); process.exit(2); }
  if (dryRun) {
    const r = await projectGenDryRun(config);
    for (const line of r.lines) console.log(`project-gen: ${line}`);
    console.log(r.recommended ? "project-gen: run it before building this program" : "project-gen: the program is suited to a plain build");
    process.exit(0);
  }
  try { await projectGen(config, { force }); } catch (e) { console.error(`scriptw: ${e.message}`); process.exit(1); }
  process.exit(0);
}
if (command === "install-browser") {
  const { installBrowser } = await import("../lib/compile.mjs");
  let shell = false, version, dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--shell") shell = true;
    else if (a === "--version") version = argv[++i];
    else if (a === "--dry-run") dryRun = true;
    else { console.error(`scriptw: unknown install-browser option ${a}\n${USAGE}`); process.exit(2); }
  }
  try {
    const r = await installBrowser({ shell, ...(version ? { version } : {}), dryRun });
    if (dryRun) console.log(`would download ${r.plan.url}${r.plan.bytes ? ` (${(r.plan.bytes / 1048576).toFixed(0)} MB)` : ""}\ninto ${r.plan.dir}`);
  } catch (e) { console.error(`scriptw: ${e.message}`); process.exit(1); }
  process.exit(0);
}
if (command === "prove-split") {
  if (argv.length !== 2 || argv.some((a) => a.startsWith("-"))) { console.error("scriptw: prove-split takes <whole.wasm> and <first.wasm>"); process.exit(2); }
  const { proveSplit } = await import("../lib/compile.mjs");
  const missing = argv.find((file) => !fs.existsSync(file));
  if (missing !== undefined) { console.error(`scriptw: ${missing} does not exist`); process.exit(2); }
  const proof = await proveSplit(argv[0], argv[1]);
  console.log(proof.proven ? `proven: ${argv[1]} with its parts is ${argv[0]} (${provenText(proof)})` : `not proven: ${proof.reason}`);
  process.exit(proof.proven ? 0 : 1);
}
if (command !== "build" && command !== "run") {
  console.error(USAGE);
  process.exit(command === undefined || command === "--help" || command === "-h" ? 0 : 2);
}

// The modules need WasmGC and JS String Builtins (Node 24); an older engine would fail at the first instantiation.
const unsupported = unsupportedRuntimeMessage();
if (unsupported !== null) {
  console.error(`scriptw: ${unsupported.replace(/^scriptw /, "")}`);
  process.exit(1);
}

let entry, out, release = false, browser = false, host, hostLib, hostFeatures, explainHost = false, wasmJit = false, small = false;
let capabilities, targets, conditions, compilePackages, nativeAny, hostMath, fastMath, intrinsics, migrateLevel, profileDir, partial = false, explainCapabilities = false;
let ffi, link, split, proveSplit = false, skipProjectGen = false, checkProjectGen = false;
let target = "wasmgc";
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "-o" || a === "--out") out = argv[++i];
  else if (a === "--target") {
    target = argv[++i];
    if (target !== "wasmgc" && target !== "native" && !target?.startsWith("native:")) {
      console.error(`scriptw: unsupported target "${target}" (wasmgc, native or native:<platform>)`);
      process.exit(2);
    }
  } else if (a === "--release") release = true;
  else if (a === "--small") small = true;
  else if (a === "--browser") browser = true;
  else if (a === "--host") {
    host = argv[++i];
    if (host === undefined || !/^[a-z][a-z0-9-]*$/.test(host)) {
      console.error(`scriptw: --host takes auto, a host set (full, ui, headless, offline) or quickjs`);
      process.exit(2);
    }
  } else if (a === "--host-features") {
    const list = argv[++i];
    if (list === undefined || !/^[+-]?[a-z]+(,[+-]?[a-z]+)*$/.test(list)) {
      console.error("scriptw: --host-features takes a comma-separated list of services, each name or -name");
      process.exit(2);
    }
    hostFeatures = list.split(",");
  } else if (a === "--explain-host") explainHost = true;
  else if (a === "--conditions") {
    const list = argv[++i];
    if (list === undefined || !/^[A-Za-z0-9_.-]+(,[A-Za-z0-9_.-]+)*$/.test(list)) { console.error("scriptw: --conditions takes a comma-separated list of condition names"); process.exit(2); }
    conditions = list.split(",");
  } else if (a === "--compile-packages") {
    const list = argv[++i];
    if (list === undefined || !/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+(,(@[a-z0-9._-]+\/)?[a-z0-9._-]+)*$/.test(list)) { console.error("scriptw: --compile-packages takes a comma-separated list of npm package names"); process.exit(2); }
    compilePackages = list.split(",");
  } else if (a === "--native-any" || a === "--no-native-any") nativeAny = a === "--native-any";
  else if (a === "--no-host-math") hostMath = false;
  else if (a === "--no-fast-math") fastMath = false;
  else if (a === "--profile") profileDir = path.resolve(argv[++i]);
  else if (a === "--partial") partial = true;
  else if (a === "--skip-project-gen") skipProjectGen = true;
  else if (a === "--check-project-gen") checkProjectGen = true;
  else if (a === "--migrate") { migrateLevel = argv[++i]; if (migrateLevel !== "exact" && migrateLevel !== "assume") { console.error(`scriptw: --migrate takes exact or assume\n${USAGE}`); process.exit(2); } }
  else if (a === "--intrinsics") {
    const file = argv[++i];
    if (file === undefined || file.startsWith("--")) { console.error("scriptw: --intrinsics takes a manifest file"); process.exit(2); }
    intrinsics = path.resolve(file);
  }
  else if (a === "--capabilities" || a === "--targets") {
    const list = argv[++i];
    if (list === undefined || list.startsWith("--")) { console.error(`scriptw: ${a} takes a comma-separated list`); process.exit(2); }
    if (a === "--capabilities") capabilities = list; else targets = list;
  } else if (a === "--explain-capabilities") explainCapabilities = true;
  else if (a === "--host-lib") hostLib = path.resolve(argv[++i]);
  else if (a === "--ffi" || a === "--link") {
    const file = argv[++i];
    if (file === undefined || file.startsWith("--")) { console.error(`scriptw: ${a} takes a JSON file`); process.exit(2); }
    if (!fs.existsSync(file)) { console.error(`scriptw: ${a}: ${file} does not exist`); process.exit(2); }
    if (a === "--ffi") ffi = path.resolve(file); else link = path.resolve(file);
  }
  else if (a === "--split") {
    const list = argv[++i];
    if (list === undefined || list.startsWith("--")) { console.error("scriptw: --split takes record, or a comma-separated list of recordings"); process.exit(2); }
    if (list === "record") split = list;
    else {
      split = list.split(",").map((file) => path.resolve(file));
      const missing = split.find((file) => !fs.existsSync(file));
      if (missing !== undefined) { console.error(`scriptw: --split: ${missing} does not exist (make it with --split record)`); process.exit(2); }
    }
  }
  else if (a === "--prove-split") proveSplit = true;
  else if (a === "--wasm-jit") wasmJit = true;
  else if (a.startsWith("-")) { console.error(`scriptw: unknown option ${a}\n${USAGE}`); process.exit(2); }
  else if (entry === undefined) entry = a;
  else { console.error(`scriptw: unexpected argument ${a}`); process.exit(2); }
}
if (entry === undefined) { console.error(USAGE); process.exit(2); }
if (skipProjectGen && checkProjectGen) { console.error("scriptw: --skip-project-gen and --check-project-gen exclude each other"); process.exit(2); }
entry = path.resolve(entry);
if (!fs.existsSync(entry)) { console.error(`scriptw: ${entry} does not exist`); process.exit(2); }

/** The project-gen check for this build; none for a build given project-gen's results. */
const startCheck = (source) => profileDir !== undefined ? null : projectGenCheck(source, {
  packages: compilePackages ?? [], ...(nativeAny === undefined ? {} : { nativeAny }), skip: skipProjectGen, check: checkProjectGen,
  log: (line) => console.error(`scriptw: ${line}`),
});

async function build(source, outPath) {
  const check = await startCheck(source);
  const r = await compile(source, { ...(check ? { check } : {}), ...(split === undefined ? {} : { split }), ...(proveSplit ? { proveSplit } : {}), outPath, release, browser, ...(conditions === undefined ? {} : { conditions }), ...(compilePackages === undefined ? {} : { compilePackages }), ...(nativeAny === undefined ? {} : { nativeAny }), ...(hostMath === undefined ? {} : { hostMath }), ...(fastMath === undefined ? {} : { fastMath }), ...(migrateLevel === undefined ? {} : { migrate: migrateLevel }), ...(partial ? { partial: true } : {}), ...(profileDir === undefined ? {} : { profile: profileDir }), ...(intrinsics === undefined ? {} : { intrinsics }), ...(ffi === undefined ? {} : { ffi }), ...(link === undefined ? {} : { link }), ...(capabilities === undefined ? {} : { capabilities }), ...(targets === undefined ? {} : { targets }) });
  if (!r.ok) {
    for (const d of r.diagnostics) console.error(formatDiagnostic(d));
    r.checkRefused?.();
    process.exit(1);
  }
  if (r.overlay?.used.length) console.error(`scriptw: ${r.overlay.used.length} typed module${r.overlay.used.length === 1 ? "" : "s"} read from ${profileDir}/src/`);
  for (const f of r.overlay?.stale ?? []) console.error(`scriptw: warning: ${f} changed since project-gen; its typed copy is not used (run project-gen again)`);
  if (r.observed?.used) console.error(`scriptw: ${r.observed.used} of the run's sites guard this build`);
  // A run whose sites were mostly left out guards almost nothing: say so, with the files.
  if (r.observed && r.observed.left > r.observed.used) console.error(`scriptw: warning: ${r.observed.left} of the run's ${r.observed.used + r.observed.left} sites were left out: ${[...r.observed.staleFiles, ...r.observed.missingFiles].slice(0, 4).join(", ")} ${r.observed.staleFiles.length + r.observed.missingFiles.length > 4 ? "and others " : ""}are not the text the run compiled (run project-gen again)`);
  for (const f of r.partial ?? []) console.error(`scriptw: fenced ${f.kind} ${f.name} (${f.file}:${f.line}): ${f.code}: ${f.message}`);
  for (const w of r.substitutionWarnings ?? []) console.error(`scriptw: warning: ${w}`);
  for (const k of r.kernels?.refused ?? []) console.error(`warning ${k.code}: ${k.message} (${k.file}:${k.line}:${k.column})`);
  if (explainCapabilities) for (const line of r.explainCapabilities) console.error(`scriptw: capabilities: ${line}`);
  return r;
}

/** Node 24 and 25 carry WebAssembly.Memory.prototype.toResizableBuffer behind a V8 flag (shipped in Node 26), which
 * NODE_OPTIONS refuses and v8.setFlagsFromString applies only to new contexts: a module that needs it reruns this
 * command in a Node started with the flag. */
const RAB_FLAG = "--experimental-wasm-rab-integration";
const rabFlagAvailable = () => { const major = Number(process.versions.node.split(".")[0]); return major === 24 || major === 25; };

async function run(wasmPath) {
  const host = await import(new URL("backend/wasmgc/host.js", compilerDist));
  const { instantiateWasmGc, chooseVariant, requiredCapabilities, detectCapabilities } = host;
  const caps = detectCapabilities();
  const required = requiredCapabilities(new Uint8Array(fs.readFileSync(wasmPath)));
  if (required?.requires.includes("resizable-memory-buffer") && !caps["resizable-memory-buffer"] && rabFlagAvailable()
    && !process.execArgv.includes(RAB_FLAG) && process.env.SCRIPTW_RAB_RERUN !== "1") {
    const r = spawnSync(process.execPath, [RAB_FLAG, ...process.execArgv, process.argv[1], "run", wasmPath], { stdio: "inherit", env: { ...process.env, SCRIPTW_RAB_RERUN: "1" } });
    process.exitCode = r.status ?? 1;
    return;
  }
  // A variant set beside the module: the first variant this engine runs.
  const setPath = `${wasmPath}.variants.json`;
  if (fs.existsSync(setPath)) wasmPath = path.join(path.dirname(wasmPath), chooseVariant(JSON.parse(fs.readFileSync(setPath, "utf8")), caps).file);
  const bytes = fs.readFileSync(wasmPath);
  let uncaught = null;
  const m = await instantiateWasmGc(bytes, {
    log: (...v) => process.stdout.write(format(...v) + "\n"),
    error: (...v) => process.stderr.write(format(...v) + "\n"),
    onUncaught: (e) => { uncaught ??= e; },
  });
  let failed = false;
  try {
    const done = m.main();
    if (done && typeof done.then === "function") await done.then(undefined, (e) => { uncaught ??= e; });
    // Settle as Node's loop would: wait while referenced timers remain, then two quiet turns, which let an unhandled
    // rejection's report (a zero-delay timer scheduled from a microtask drain) fire.
    for (let quiet = 0; uncaught === null && quiet < 2;) {
      const pending = m.pendingTimers() > 0;
      await new Promise((r) => setTimeout(r, pending ? 2 : 0));
      quiet = pending || m.pendingTimers() > 0 ? 0 : quiet + 1;
    }
  } catch (e) {
    uncaught ??= e;
  } finally {
    m.stopTimers?.();
  }
  if (uncaught !== null) {
    failed = true;
    process.stderr.write(uncaughtText(m, uncaught) + "\n");
  }
  process.exitCode = failed ? 1 : process.exitCode ?? 0;
}

/** An exception that escaped the program, as text: a compiled exception's own text (the module's exnText export), else
 * a JavaScript error's stack. */
function uncaughtText(m, e) {
  const ex = m.instance.exports;
  if (e instanceof WebAssembly.Exception) {
    if (ex.exn && ex.exnText && e.is(ex.exn)) {
      try { return `Uncaught ${String(ex.exnText(e.getArg(ex.exn, 0)))}`; } catch { /* the generic text below */ }
    }
    return "Uncaught exception thrown by the program";
  }
  try {
    return String(e?.stack ?? e);
  } catch {
    // A compiled value (a rejection reason that is a GC struct) has no JavaScript string conversion.
    try { return `Uncaught ${String(ex.exnText(e))}`; } catch { return "Uncaught exception thrown by the program"; }
  }
}

/** A native build: the compiler's executable lane with the target's companions (native.mjs). */
async function buildNative(source, outPath, platform) {
  const machine = buildMachinePlatform();
  if (machine === null) {
    console.error(`scriptw: no native build exists for this machine (${process.platform} ${process.arch})`);
    process.exit(2);
  }
  const missing = missingCompanions(requiredCompanions(machine, platform, { browser, host, hostLib }), compilerDist);
  if (missing.length > 0) {
    console.error(missingCompanionMessage(missing, platform, machine));
    process.exit(1);
  }
  if (platform !== machine) process.env.SCRIPTC_TARGET = NATIVE_PLATFORMS[platform].triple;
  const { compile } = await import(new URL("index.js", compilerDist));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const check = await startCheck(source);
  const r = await compile(source, {
    ...(check ? { onLowered: check.lowered } : {}),
    outDir: path.dirname(outPath),
    outPath,
    outputKind: "exe",
    backend: "llvm",
    ...(migrateLevel === undefined ? {} : { migrate: migrateLevel }), ...(partial ? { partial: true } : {}), ...(profileDir === undefined ? {} : { profile: profileDir }),
    // As for WasmGC: a package's `wasmgc` export is its source for compiled builds (scriptw/int and the other intrinsic
    // libraries ship their TypeScript there), whichever backend compiles it.
    conditions: ["wasmgc", ...(conditions ?? []).filter((c) => c !== "wasmgc")],
    ...(release || small ? {} : { optimization: "dev" }),
    ...(small ? { smallCode: true } : {}),
    ...(browser ? { browser: true } : {}),
    ...(host === undefined ? {} : { host }),
    ...(hostFeatures === undefined ? {} : { hostFeatures }),
    ...(explainHost ? { explainHost: true } : {}),
    ...(hostLib === undefined ? {} : { hostLib }),
    ...(ffi === undefined ? {} : { ffiProfilePath: ffi }),
    ...(wasmJit ? { wasmJit: true } : {}),
    ...(platform === "android-arm64" ? { nativeOutput: "android-main" } : {}),
  });
  // What the build decided on its own, such as page workers compiled one piece each, and why.
  for (const note of r.notes ?? []) console.error(`scriptw: note: ${note}`);
  if (!r.ok) {
    for (const d of r.diagnostics) {
      console.error(d.loc?.file ? `${d.loc.file}: ${d.code}: ${d.message}` : `${d.code}: ${d.message}`);
      if (d.hint) console.error(`  hint: ${d.hint}`);
    }
    check?.refused(r.diagnostics);
    process.exit(1);
  }
  return r.binaryPath;
}

/** A written file as the user sees it: relative to the working directory, compared as real paths. process.cwd() is
 * already real, so a path through a symlink (macOS's /var is /private/var) would otherwise come out as ../../… */
function shownPath(file) {
  let real = file;
  try { real = fs.realpathSync(file); } catch { /* not there: as given */ }
  let cwd = process.cwd();
  try { cwd = fs.realpathSync(cwd); } catch { /* as reported */ }
  return path.relative(cwd, real) || file;
}

const nativeTarget = target === "wasmgc" ? null : parseNativeTarget(target, buildMachinePlatform());
if (nativeTarget?.error) {
  console.error(`scriptw: ${nativeTarget.error}`);
  process.exit(2);
}
if (nativeTarget !== null && (capabilities !== undefined || targets !== undefined || explainCapabilities || compilePackages !== undefined)) {
  console.error("scriptw: --capabilities, --targets, --explain-capabilities and --compile-packages apply to --target wasmgc");
  process.exit(2);
}
if (nativeTarget === null && small) {
  console.error("scriptw: --small applies to --target native");
  process.exit(2);
}
if (nativeTarget === null && (host !== undefined || hostLib !== undefined || hostFeatures !== undefined || explainHost || wasmJit)) {
  console.error("scriptw: --host, --host-features, --explain-host, --host-lib and --wasm-jit apply to --target native");
  process.exit(2);
}
if (nativeTarget !== null && link !== undefined) {
  console.error("scriptw: --link applies to --target wasmgc (a native build links the archives its --ffi manifest lists)");
  process.exit(2);
}
if (split !== undefined && (nativeTarget !== null || command !== "build")) {
  console.error("scriptw: --split applies to build with --target wasmgc");
  process.exit(2);
}
if (proveSplit && !Array.isArray(split)) {
  console.error("scriptw: --prove-split applies to a build with --split <recording.json>");
  process.exit(2);
}
if (nativeTarget === null && command !== "build" && (link !== undefined || ffi !== undefined)) {
  console.error("scriptw: run does not load a linked module: build it, then instantiate it beside the modules it links with (instantiateLinked in scriptw/host; see docs/linking.md)");
  process.exit(2);
}

if (nativeTarget !== null) {
  const platform = nativeTarget.platform;
  const stem = entry.replace(/\.(m|c)?[jt]sx?$/, "");
  const defaultOut =
    platform === "android-arm64" ? path.join(stem, "libmain.so") : stem + (NATIVE_PLATFORMS[platform].os === "win32" ? ".exe" : "");
  if (command === "build") {
    const written = await buildNative(entry, path.resolve(out ?? defaultOut), platform);
    console.error(`scriptw: wrote ${shownPath(written)}`);
  } else {
    if (platform !== buildMachinePlatform()) {
      console.error(`scriptw: run builds for this machine; use build to cross-build for ${platform}`);
      process.exit(2);
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-native-"));
    try {
      const binary = await buildNative(entry, path.join(dir, path.basename(defaultOut)), platform);
      const r = spawnSync(binary, [], { stdio: "inherit" });
      process.exitCode = r.status ?? 1;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
} else if (command === "build") {
  const target = path.resolve(out ?? entry.replace(/\.(m|c)?[jt]sx?$/, "") + ".wasm");
  const built = await build(entry, target);
  for (const v of built.variants) {
    console.error(`scriptw: wrote ${shownPath(v.wasmPath)}`);
    const report = split === undefined || split === "record" ? null : JSON.parse(fs.readFileSync(`${v.wasmPath}.split.json`, "utf8"));
    for (const part of report?.parts ?? []) console.error(`scriptw: wrote ${shownPath(path.join(path.dirname(v.wasmPath), part.file))}`);
    if (report?.proof) console.error(`scriptw: proven equal to the module built whole: ${provenText(report.proof)}`);
    if (report?.split === false) console.error(`scriptw: ${shownPath(v.wasmPath)} is whole: ${report.reason}`);
    if (report?.stale) console.error(`scriptw: ${report.stale} recorded functions are not in this build: record again when the program has changed much`);
  }
  if (built.kernels) for (const f of [built.kernels.wgsl, built.kernels.manifest]) console.error(`scriptw: wrote ${shownPath(f)}`);
} else if (entry.endsWith(".wasm")) {
  await run(entry);
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wasmgc-run-"));
  try {
    await run((await build(entry, path.join(dir, "main.wasm"))).wasmPath);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
