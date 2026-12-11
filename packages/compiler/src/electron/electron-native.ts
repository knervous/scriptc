/* scriptw project-gen --electron --native: an Electron app compiled whole to one native executable on scriptw's own host.
 *
 * No Electron, Chromium or Node at run time. The app's layers (found as project-gen --electron finds them: the main
 * process's source, or the config's "layers") become one native page program, linked against the native Electron host
 * (native/host/crates/electron-host: scriptc-host with a layer serving `electron`, the Node builtins a main process
 * reads, and the app's other layers as threads). A window's page is the host's Blitz document.
 *
 * The generator writes a small scaffold under <app>/.scriptw/native-src (it names the app's sources and holds no app
 * code) and compiles it:
 * - layers.ts registers every layer with the host's `scriptw:electron-native` module: a preload and a page's scripts
 *   as deferred import()s of their sources, which the host runs when loadFile names their page; a utility process and
 *   a worker thread as a worker piece (scriptw_child_<n>.ts, a wrapper that imports the layer and hands its parent's
 *   messages to the app's port), which the host starts when the main process forks it;
 * - entry.ts imports layers.ts, then the main process's source, which runs at start;
 * - tsconfig.json extends the app's own, lists its declaration directories, and allows the scaffold's `.ts` imports.
 * <out> (default <app>/.scriptw/electron-native) is the app to ship: the executable, each loadFile page without its
 * compiled scripts and with its local files, and scriptw-electron.json (schema scriptw-electron-native/1). The app's
 * root (app.getAppPath()) is the executable's folder, or SCRIPTW_ELECTRON_HOST_APP_ROOT.
 *
 * Assets: the files the program reaches by URL (the compile result's `assets`: its `?url` imports, and the .wasm files
 * `new URL(literal, import.meta.url)` names, node_modules included) are named in the executable by their mapped file:
 * URLs, which the host reads under its document root (the executable's folder). Each is copied to <out> at its mapped
 * path (<out>/app/... under the default map).
 *
 * The network: a third archive has the host's `net` service (and `wasm`). The compiler links it when the app's code can
 * reach the network: XMLHttpRequest, or a fetch whose URL the source does not show to be relative or of the app's own
 * scheme (hostLibNet).
 *
 * WebAssembly: the host has two archives, without and with its `wasm` service (wasmtime). The compiler links the second
 * only when the app's code reaches `WebAssembly` (hostLibWasm). The app's .wasm files (outside node_modules, plus
 * config.wasm) are copied into <out> at their paths; those and the .wasm assets are precompiled for this machine into
 * <out>/scriptw-wasm/ by scriptc-wasm-aot, which the runtime-only host needs: it runs precompiled modules alone, found
 * by their bytes' SHA-256 (docs/electron-native.md, "WebAssembly"). So are the modules the program carries as base64
 * text (embedded-wasm.ts). `wasmJit` links the wasm archive built with
 * wasmtime's JIT instead (build-electron-host.mjs --wasm=jit), so modules no precompiled file matches compile at run
 * time.
 *
 * project-gen --electron (electron-gen.ts) is unchanged by this: the two share only the layer detection. The mapping,
 * what an app gives up and the measured numbers are in docs/electron-native.md. */
import { typedPortsFor, type PortSkip, type PortUse } from "../frontend/typed-ports.js";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { createRequire } from "node:module";
import { basename, dirname, extname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { sourceSitePaths, type SourcePathPrefixMap } from "../source-paths.js";
import { repositoryAround } from "../source-root.js";
import { resolveTypeDirective } from "../frontend/resolve.js";
import { ELECTRON_REPORT, electronVersion, pageScripts, planElectronApp, scriptOutput, type ElectronGenConfig, type ElectronLayer } from "./electron-gen.js";
import { givesPagesNode, pageProgramConfig, pageWorkerPieces, programModule } from "../frontend/page-worker-pieces.js";
import { configPathsMap, nodeRunsAsEsm } from "../frontend/program.js";
import { readFunctionCounts, writeFunctionProfile } from "../profile/functions.js";
import { packageWorkers, pageModules, pageStyles, sheetReferences } from "./page-styles.js";
import { stripJsonc } from "../frontend/jsonc.js";
import { hostPackPackage, parseHostPackManifest, type HostPackElectron } from "../backend/host-island.js";
import { copyExtraResources, extraResourcesOf, writeMacBundle } from "./bundle.js";
import { hostArchiveBuild } from "./host-archive.js";
import { appBuildPaths, hostBuildPaths } from "./host-build-paths.js";
import { embeddedWasmModules } from "./embedded-wasm.js";
import { claimBuildFolder } from "./build-folder.js";
import type { PartialFence } from "../partial/partial.js";

const REPORT_SCHEMA = "scriptw-electron-native/1";
/** The executeJavaScript sources the host serves (electron-host `exec`): a property path (`document.title`), or a call
 * of one with JSON arguments (`window.smoke()`, `api.run(1, "a")`), written as a string literal. */
const EXECUTE_JAVASCRIPT_CHECK = {
  module: "electron", method: "executeJavaScript",
  source: String.raw`^\s*[\w$]+(?:\s*\.\s*[\w$]+)*\s*(?:\([\s\S]*\))?\s*;?\s*$`,
  message: "executeJavaScript with source the native host cannot run (it has no JavaScript engine); use IPC instead (ipcMain.handle in the main process, ipcRenderer.invoke from the preload)",
  hint: 'the host serves a string literal that reads a property path ("document.title") or calls a page function with JSON arguments ("window.run(1, true)")',
};
const SCAFFOLD = join(".scriptw", "native-src");
const HEADER = "// Generated by scriptw project-gen --electron --native. It names the app's sources and holds no app code.\n";

export interface ElectronNativeConfig extends ElectronGenConfig {
  /** The native Electron host's archive (default: SCRIPTW_ELECTRON_HOST_LIB, else the host pack's (its manifest's
   * `electron` key; SCRIPTW_HOST_PACK, else the installed `@scriptw/host-<platform>`), else a checkout's
   * native/host/target/release build of scriptc-electron-host). */
  hostLib?: string;
  /** The host archive's link arguments (default: SCRIPTC_HOST_LINK_ARGS, else the host pack's for an archive from it,
   * else the macOS frameworks it needs). */
  hostLinkArgs?: string[];
  /** The executable's name (default: package.json's productName, else its name). */
  name?: string;
  /** The native Electron host built with WebAssembly (default: SCRIPTW_ELECTRON_HOST_LIB_WASM, else the host pack's,
   * else a checkout's native/host/target/release build): linked in place of hostLib when the app's code reaches
   * `WebAssembly`. */
  hostLibWasm?: string;
  /** The native Electron host built with the network and WebAssembly (default: SCRIPTW_ELECTRON_HOST_LIB_NET, else the
   * host pack's, else a checkout's libscriptc_electron_host_net.a): linked in place of both others when the app's code
   * can reach the network (7 MB more). */
  hostLibNet?: string;
  /** WebAssembly with wasmtime's JIT (Cranelift, about 8 MB more): the wasm archive is the JIT build (default:
   * SCRIPTW_ELECTRON_HOST_LIB_WASM_JIT, else a checkout's libscriptc_electron_host_wasm_jit.a; hostLibWasm still names
   * one), so a module made or downloaded at run time compiles. The app's own .wasm files are precompiled either way. */
  wasmJit?: boolean;
  /** The precompiler (default: SCRIPTW_WASM_AOT, else the host pack's bin/scriptc-wasm-aot, else a checkout's
   * native/host/target/release/scriptc-wasm-aot). */
  wasmPrecompiler?: string;
  /** More .wasm files to ship and precompile, relative to the app (the app's own outside node_modules are found). */
  wasm?: string[];
  /** macOS: write <out>/<productName>.app instead of a bare executable (bundle.ts): the executable in Contents/MacOS,
   * the app's files under Contents/Resources/app (where the host finds them), an Info.plist from package.json, the
   * icon, and a signature. */
  bundle?: boolean;
  /** The bundle's icon, relative to the app: an .icns, or an image `sips` converts (default: electron-builder's
   * build.mac.icon or build.icon in package.json, when it names a file). */
  icon?: string;
  /** The codesign identity the bundle is signed with (default "-", an ad-hoc signature). A Developer ID identity signs
   * with the hardened runtime and a timestamp, ready for notarization (docs/electron-native.md, "Packaging"). */
  signIdentity?: string;
  /** Entitlements for a signature with a real identity (a plist; an app with WebAssembly likely needs
   * com.apple.security.cs.allow-jit under the hardened runtime, unchecked). */
  entitlements?: string;
  /** False keeps the symbols in the bundled executable; by default they stay in a copy beside the bundle. */
  strip?: boolean;
  /** The workers packages start themselves that the app uses (`new Worker(new URL("x.worker.js", import.meta.url))` in a
   * package): their files' names without the extension, such as "x.worker". Each becomes a worker piece, a program of
   * its own. The report lists the ones left out. */
  packageWorkers?: string[];
  /** A project-gen output directory, relative to the app (docs/profile-pipeline.md): the functions its counted runs found
   * cold are compiled for size, and its overlay's typed copies are read. */
  profile?: string;
  /** Builds the app with a counter per function (into <app>/.scriptw/electron-native-record by default), runs it, and
   * writes which functions are hot into `profile` (default .scriptw/gen). `sessions`: one run each, with these
   * environment variables and arguments, ended after `ms` if it has not ended itself (its counts are lost then). Without
   * sessions the app opens once, for someone to use and quit. */
  record?: boolean | { sessions: { env?: Record<string, string>; args?: string[]; ms?: number }[] };
  /** A test build: the host honours its test variables (`<PREFIX>DIALOG_PATHS` and `DIALOG_BUTTON` answer the dialogs,
   * `<PREFIX>SHELL=echo` prints the shell's calls), for a run with no one at the screen. Off by default: a shipped build
   * ignores them, so its environment cannot answer its dialogs or silence its shell. */
  testHooks?: boolean;
  /** The migration rules the build runs first (docs/migration.md): "exact" (the default) keeps only the edits that
   * leave behavior unchanged, "assume" adds the ones that rely on a stated assumption, false builds the source as
   * written. The edits apply to the build's copy only: the app's files are not changed. Their list is written to
   * <out>/migrate.json and counted in the log. */
  migrate?: "exact" | "assume" | false;
}

export interface ElectronNativeResult {
  out: string;
  executable: string;
  /** With `bundle`: the .app (the executable is inside it). */
  bundle?: string;
  executableBytes: number;
  /** The Electron version process.versions.electron reports (the app's installed electron). */
  electron: string;
  layers: ElectronLayer[];
  pages: string[];
  notes: string[];
  written: string[];
  /** The .wasm files precompiled (their SHA-256 names the precompiled module): the app's, by their paths relative to
   * it, and the .wasm assets, by their mapped paths. */
  wasm: { file: string; key: string; bytes: number; artifactBytes: number }[];
  /** The files the program reaches by URL, shipped at their mapped paths under <out> (`file`: the mapped path). */
  assets: { file: string; bytes: number }[];
  /** A partial build's fences (`compile: { partial: true }`): the code that throws its refusal where it runs. */
  fences: PartialFence[];
  ms: number;
}

/** A refusal the compile put off until run time (compile()'s onDeferred): it throws where it runs. */
export interface DeferredRefusal { code: string; message: string; file?: string; start?: number }

export type CompileExe = (entry: string, outPath: string, options: Record<string, unknown>) =>
  Promise<{ ok: boolean; message?: string; binaryPath?: string; assets?: readonly string[]; fences?: PartialFence[]; deferred?: readonly DeferredRefusal[]; notes?: readonly string[] }>;

const toPosix = (p: string) => p.split(sep).join("/");

/** project-gen's line for each refusal a build put off until run time, once each, with its file (relative to the app)
 * and line: such a refusal is no fence, so without these lines the build's log never names it. */
export function deferredRefusalLines(app: string, deferred: readonly DeferredRefusal[],
  read: (file: string) => string | null = (file) => existsSync(file) ? readFileSync(file, "utf8") : null): string[] {
  const texts = new Map<string, string | null>(), lines: string[] = [];
  for (const d of deferred) {
    let where = "";
    if (d.file !== undefined) {
      if (!texts.has(d.file)) texts.set(d.file, read(d.file));
      const text = texts.get(d.file);
      const line = text != null && d.start !== undefined ? text.slice(0, d.start).split("\n").length : undefined;
      where = ` (${toPosix(relative(app, d.file))}${line === undefined ? "" : `:${line}`})`;
    }
    const entry = `project-gen --electron --native: deferred to run time${where}: ${d.code} ${d.message}`;
    if (!lines.includes(entry)) lines.push(entry);
  }
  return lines;
}
/** An import specifier for `to` from a module in `fromDir`. */
const importOf = (fromDir: string, to: string) => { const r = toPosix(relative(fromDir, to)); return r.startsWith(".") ? r : `./${r}`; };
const str = JSON.stringify;

/** The macOS frameworks and libraries the host archive links against (rustc's native-static-libs for scriptc-host with
 * its window). */
const DARWIN_LINK_ARGS = ["-framework", "AppKit", "-framework", "CoreVideo", "-framework", "Security", "-framework", "CoreFoundation", "-framework", "QuartzCore",
  "-framework", "CoreGraphics", "-framework", "Metal", "-framework", "Foundation", "-framework", "CoreText", "-lobjc", "-liconv"];

/** The host pack's Electron host (build-host-pack.mjs --sets ...,electron), when there is a pack for this machine and it
 * has one: SCRIPTW_HOST_PACK, else the installed `@scriptw/host-<platform>` package, as the compiler finds the pack. */
interface ElectronPack extends HostPackElectron {
  root: string;
}

function electronPack(): ElectronPack | undefined {
  let root = process.env["SCRIPTW_HOST_PACK"] || undefined;
  if (root === undefined) {
    const platform = process.platform === "linux" ? `linux-${process.arch}-gnu` : `${process.platform}-${process.arch}`;
    try {
      root = dirname(createRequire(import.meta.url).resolve(`${hostPackPackage(platform)}/package.json`));
    } catch {
      return undefined;
    }
  }
  const manifestPath = join(root, "host-pack.json");
  if (!existsSync(manifestPath)) return undefined;
  const manifest = parseHostPackManifest(JSON.parse(readFileSync(manifestPath, "utf8")), manifestPath);
  return "electron" in manifest && manifest.electron !== undefined ? { root: resolve(root), ...manifest.electron } : undefined;
}

/** One of the pack's Electron archives, checked against its manifest's checksum. */
function packArchive(pack: ElectronPack | undefined, key: keyof HostPackElectron["archives"]): string | undefined {
  const entry = pack?.archives[key];
  if (pack === undefined || entry === undefined) return undefined;
  const path = join(pack.root, entry.path);
  if (!existsSync(path)) throw new Error(`project-gen --electron --native: the host pack at ${pack.root} names ${entry.path}, which is missing`);
  if (createHash("sha256").update(readFileSync(path)).digest("hex") !== entry.sha256) {
    throw new Error(`project-gen --electron --native: ${path} does not match the host pack's checksum`);
  }
  return path;
}

/** What a release host costs an app compiled for size: one program's objects linked with each host on macOS arm64. */
const RELEASE_HOST_COST = "about 6.5 MB more than the small one (a 78.0 MB editor app, stripped, is 84.4 MB with it)";

/** A checkout's build of a host archive: for an app compiled for size the small one (build-electron-host.mjs --small)
 * where it is built, else the release one. */
function checkoutArchive(config: ElectronNativeConfig, stem: string): string | undefined {
  // dist/electron/ is four levels under the repository.
  const target = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../native/host/target");
  const file = process.platform === "win32" ? `${stem}.lib` : `lib${stem}.a`;
  return [...(config.compile?.["smallCode"] === true ? ["small"] : []), "release"].map((profile) => join(target, profile, file)).find((path) => existsSync(path));
}

function hostLibrary(config: ElectronNativeConfig, pack: ElectronPack | undefined): string {
  const named = config.hostLib ?? (process.env["SCRIPTW_ELECTRON_HOST_LIB"] || undefined);
  if (named !== undefined) {
    if (!existsSync(named)) throw new Error(`project-gen --electron --native: no host archive at ${named}`);
    return resolve(named);
  }
  const packed = packArchive(pack, "host");
  if (packed !== undefined) return packed;
  const built = checkoutArchive(config, "scriptc_electron_host");
  if (built !== undefined) return built;
  throw new Error("project-gen --electron --native: no native Electron host archive; build it (node native/host/scripts/build-electron-host.mjs, or a host pack with build-host-pack.mjs --sets full,electron) or name it with --host-lib or SCRIPTW_ELECTRON_HOST_LIB");
}

/** The host archive with WebAssembly (its JIT build with wasmJit), when there is one. */
function hostLibraryWasm(config: ElectronNativeConfig, pack: ElectronPack | undefined): string | undefined {
  const jit = config.wasmJit === true;
  const named = config.hostLibWasm ?? (process.env[jit ? "SCRIPTW_ELECTRON_HOST_LIB_WASM_JIT" : "SCRIPTW_ELECTRON_HOST_LIB_WASM"] || undefined);
  if (named !== undefined) {
    if (!existsSync(named)) throw new Error(`project-gen --electron --native: no host archive at ${named}`);
    return resolve(named);
  }
  // The pack's, beside the pack's host only: one build's archives link with one list of arguments.
  if (config.hostLib === undefined && !process.env["SCRIPTW_ELECTRON_HOST_LIB"]) {
    const packed = packArchive(pack, jit ? "wasm-jit" : "wasm");
    if (packed !== undefined) return packed;
  }
  return checkoutArchive(config, jit ? "scriptc_electron_host_wasm_jit" : "scriptc_electron_host_wasm");
}

/** The host archive with the network (and WebAssembly), when there is one. The JIT archive has the network too. */
function hostLibraryNet(config: ElectronNativeConfig, pack: ElectronPack | undefined, wasm: string | undefined): string | undefined {
  const named = config.hostLibNet ?? (process.env["SCRIPTW_ELECTRON_HOST_LIB_NET"] || undefined);
  if (named !== undefined) {
    if (!existsSync(named)) throw new Error(`project-gen --electron --native: no host archive at ${named}`);
    return resolve(named);
  }
  if (config.wasmJit === true) return wasm;
  // A host of the app's own decides for itself what it is built with.
  if (config.hostLib !== undefined || process.env["SCRIPTW_ELECTRON_HOST_LIB"]) return undefined;
  const packed = packArchive(pack, "net");
  if (packed !== undefined) return packed;
  return checkoutArchive(config, "scriptc_electron_host_net");
}

/** The precompiler, when there is one: named, else the host pack's (built with its archives), else a checkout's. */
function wasmPrecompiler(config: ElectronNativeConfig, pack: ElectronPack | undefined): string | undefined {
  const named = config.wasmPrecompiler ?? (process.env["SCRIPTW_WASM_AOT"] || undefined);
  if (named !== undefined) {
    if (!existsSync(named)) throw new Error(`project-gen --electron --native: no WebAssembly precompiler at ${named}`);
    return resolve(named);
  }
  if (pack?.precompiler !== undefined) {
    const path = join(pack.root, pack.precompiler.path);
    if (!existsSync(path)) throw new Error(`project-gen --electron --native: the host pack at ${pack.root} names ${pack.precompiler.path}, which is missing`);
    if (createHash("sha256").update(readFileSync(path)).digest("hex") !== pack.precompiler.sha256) {
      throw new Error(`project-gen --electron --native: ${path} does not match the host pack's checksum`);
    }
    // An npm package's files may arrive without their mode.
    if (process.platform !== "win32" && (statSync(path).mode & 0o111) === 0) chmodSync(path, 0o755);
    return path;
  }
  const built = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../native/host/target/release", process.platform === "win32" ? "scriptc-wasm-aot.exe" : "scriptc-wasm-aot");
  return existsSync(built) ? built : undefined;
}

/** The app's .wasm files: its own outside node_modules, dot folders and the output, then config.wasm's. Relative to
 * the app, posix. */
function appWasmFiles(app: string, out: string, extra: readonly string[]): string[] {
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === "node_modules" || e.name.startsWith(".") || resolve(p) === resolve(out)) continue;
        walk(p);
      } else if (e.isFile() && e.name.endsWith(".wasm")) found.add(toPosix(relative(app, p)));
    }
  };
  walk(app);
  for (const f of extra) {
    const p = resolve(app, f);
    if (!existsSync(p) || !statSync(p).isFile()) throw new Error(`project-gen --electron --native: config.wasm names ${f}, which is not a file`);
    found.add(toPosix(relative(app, p)));
  }
  return [...found].sort();
}

/** Where an asset ships under <out>, relative: its mapped path without the root (and a Windows drive, which the host's
 * file: URL routing drops too), or null when the map leaves it relative (`~/...`), a URL no document root holds. */
function shippedAssetPath(mapped: string): string | null {
  const path = mapped.replaceAll("\\", "/").replace(/^[A-Za-z]:(?=\/)/, "");
  if (!path.startsWith("/")) return null;
  const rel = posix.normalize(path).replace(/^\/+/, "");
  return rel === "" || rel.startsWith("../") ? null : rel;
}

/** The stylesheets of a page's lazy chunks, as hrefs of the page beside the files they name. A bundler gives each lazily
 * imported chunk its own stylesheet, which its JavaScript loads before the chunk runs; that JavaScript is compiled into
 * the executable, and the built HTML links the entry's stylesheet alone. So: the `.css` files in the folders the HTML's
 * stylesheet links and module scripts name that a script there loads by name (Vite's list of a chunk's files), except
 * those an HTML file beside it links. A stylesheet no script names (a theme, a page written by hand) is left alone. */
export function lazyStylesheets(html: string): { href: string; file: string }[] {
  const root = dirname(html);
  const read = (file: string) => {
    const text = readFileSync(file, "utf8");
    const linked = [...text.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0])
      .filter((tag) => /\brel\s*=\s*["']?stylesheet\b/i.test(tag))
      .flatMap((tag) => /\bhref\s*=\s*["']([^"'#?]+)/i.exec(tag)?.[1] ?? []);
    return { linked, scripts: [...text.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"'#?]+)[^>]*>/gi)].filter((m) => /\btype\s*=\s*["']?module\b/i.test(m[0])).map((m) => m[1]!) };
  };
  // A root-relative href (the bundler's default base) is served from the HTML's own folder.
  const onDisk = (href: string) => resolve(root, href.replace(/^\/+/, ""));
  const own = read(html);
  const linked = new Set<string>();
  for (const f of readdirSync(root)) if (/\.html?$/i.test(f)) for (const href of read(join(root, f)).linked) linked.add(onDisk(href));
  const found = new Map<string, string>();
  const seen = new Set<string>();
  for (const ref of [...own.linked, ...own.scripts]) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) continue;
    const dir = dirname(onDisk(ref));
    if (seen.has(dir) || relative(root, dir).startsWith("..") || !existsSync(dir)) continue;
    seen.add(dir);
    const files = readdirSync(dir).sort();
    const sheets = files.filter((f) => f.endsWith(".css") && !linked.has(join(dir, f)));
    const scripts = sheets.length === 0 ? [] : files.filter((f) => /\.m?js$/.test(f)).map((f) => readFileSync(join(dir, f), "utf8"));
    for (const f of sheets) if (scripts.some((text) => text.includes(`/${f}"`))) found.set(join(dir, f), ref.slice(0, ref.lastIndexOf("/") + 1) + f);
  }
  return [...found].map(([file, href]) => ({ href, file }));
}

/** The built HTML of a page the app serves itself (a layer with `url`): the usual outputs of the package its script
 * is in. */
function builtPage(source: string): string | undefined {
  let root = dirname(source);
  while (!existsSync(join(root, "package.json"))) {
    if (dirname(root) === root) return undefined;
    root = dirname(root);
  }
  return ["dist/index.html", "out/renderer/index.html", "dist/renderer/index.html", "build/index.html"].map((p) => join(root, p)).find((p) => existsSync(p));
}

function hostLinkArgs(config: ElectronNativeConfig, notes: string[], packed: ElectronPack | undefined): string[] | undefined {
  if (config.hostLinkArgs) return config.hostLinkArgs;
  if (process.env["SCRIPTC_HOST_LINK_ARGS"]) return undefined; // compile reads it
  // The pack's own (rustc's native-static-libs for the target it was built for) for an archive from it.
  if (packed !== undefined) return packed.linkArgs;
  if (process.platform === "darwin") return DARWIN_LINK_ARGS;
  notes.push(`no link arguments for the host archive on ${process.platform}; pass --host-link-args (rustc --print=native-static-libs for scriptc-electron-host)`);
  return undefined;
}

/** The default source path map: the app's repository (repositoryAround: the nearest folder above it with a `.git`, else
 * the app) as `/app`, then the home folder as `~`, so a source outside the repository names no user either. */
const sourcePathMap = (app: string): [string, string][] => [[repositoryAround(join(app, "package.json")), "/app"], [homedir(), "~"]];

/** A tsconfig's JSON (comments and trailing commas stripped), or null. */
function readConfig(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(stripJsonc(readFileSync(file, "utf8"))) as Record<string, unknown>;
  } catch { return null; }
}

/** A tsconfig's compiler options through its `extends` chain (the nearer config's value wins) and the `include` that
 * applies to it (its own, else the nearest inherited one), absolute. `paths` targets are made absolute against the
 * baseUrl or the config that writes them, as TypeScript resolves an inherited map. */
function effectiveConfig(file: string, seen = new Set<string>()): { options: Record<string, unknown>; include?: string[] } {
  const c = seen.has(file) || seen.size > 32 ? null : readConfig(file);
  seen.add(file);
  if (!c) return { options: {} };
  const dir = dirname(file);
  const parents = typeof c["extends"] === "string" ? [c["extends"]] : Array.isArray(c["extends"]) ? (c["extends"] as unknown[]).filter((e): e is string => typeof e === "string") : [];
  const merged: { options: Record<string, unknown>; include?: string[] } = { options: {} };
  for (const spec of parents) {
    let parent: string | null = null;
    if (spec.startsWith(".") || isAbsolute(spec)) {
      const p = resolve(dir, spec);
      parent = existsSync(p) && statSync(p).isFile() ? p : existsSync(`${p}.json`) ? `${p}.json` : null;
    } else {
      for (const candidate of [spec, `${spec}/tsconfig.json`]) {
        try { parent = createRequire(file).resolve(candidate); break; } catch { /* the next form */ }
      }
    }
    if (parent === null) continue;
    const up = effectiveConfig(parent, seen);
    Object.assign(merged.options, up.options);
    if (up.include) merged.include = up.include;
  }
  const own = (c["compilerOptions"] ?? {}) as Record<string, unknown>;
  const base = typeof own["baseUrl"] === "string" ? resolve(dir, own["baseUrl"]) : (merged.options["baseUrl"] as string | undefined) ?? dir;
  if (typeof own["baseUrl"] === "string") merged.options["baseUrl"] = base;
  for (const [k, v] of Object.entries(own)) {
    if (k === "baseUrl") continue;
    if (k === "paths" && v !== null && typeof v === "object") {
      const paths: Record<string, string[]> = {};
      for (const [key, targets] of Object.entries(v as Record<string, unknown>)) {
        if (Array.isArray(targets)) paths[key] = targets.filter((t): t is string => typeof t === "string").map((t) => resolve(base, t));
      }
      merged.options["paths"] = paths;
    } else merged.options[k] = v;
  }
  // An inherited map written relative to its own config, when a nearer config sets baseUrl, keeps its targets: they
  // were made absolute where they were read.
  if (Array.isArray(c["include"])) merged.include = (c["include"] as unknown[]).filter((i): i is string => typeof i === "string").map((i) => resolve(dir, i));
  return merged;
}

/** The directory an `include` entry covers (a glob covers the directory before its first wildcard). */
function includeDir(entry: string): string {
  const star = entry.search(/[*?[{]/);
  return star < 0 ? entry : dirname(entry.slice(0, star) + "x");
}

/** The tsconfig a source file is written to: the nearest tsconfig.json above it, or, for a solution-style config (no
 * files of its own, only `references`), the referenced config whose `include` covers the file. */
function sourceConfig(file: string): string | null {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const p = join(dir, "tsconfig.json");
    if (existsSync(p)) {
      const c = readConfig(p);
      const refs = Array.isArray(c?.["references"]) ? c["references"] as { path?: unknown }[] : [];
      const solution = Array.isArray(c?.["files"]) && (c["files"] as unknown[]).length === 0 && refs.length > 0;
      if (!solution) return p;
      for (const ref of refs) {
        if (typeof ref.path !== "string") continue;
        const rp = resolve(dir, ref.path);
        const cfg = existsSync(rp) && statSync(rp).isDirectory() ? join(rp, "tsconfig.json") : rp;
        const inc = effectiveConfig(cfg).include ?? [dirname(cfg)];
        if (inc.some((i) => { const d = includeDir(i); return file === d || file.startsWith(d + sep); })) return cfg;
      }
      return p;
    }
    if (dirname(dir) === dir) return null;
  }
}

/** Options a layer's own tsconfig shapes its sources with, taken into the one program when the app's config does not
 * set them (a renderer written to a bundler's config beside a main process written to Node's). */
const LAYER_OPTIONS = ["jsx", "jsxImportSource", "jsxFactory", "jsxFragmentFactory", "experimentalDecorators", "emitDecoratorMetadata", "useDefineForClassFields"] as const;

/** The scaffold's tsconfig: the app's options (through `extends`), its declaration directories (`include`, its own and
 * those of the configs it references, rebased), and `types` with node and electron, as one program needs for every layer.
 * A layer whose source is written to another tsconfig (its nearest, through a solution config's references) adds what
 * that config's sources need: its `paths` (absolute; a name the app's config maps keeps the app's target, with a note),
 * `types` (as a declaration file in `include` when the name resolves only from that config's folder), `lib`, `customConditions`, `include`, the JSX and decorator options the app's config leaves unset, and
 * `noImplicitAny: false`. When the layer's config resolves modules as a bundler and the app's as Node (node16/nodenext),
 * the program resolves as a bundler, which also takes the imports Node's resolution does. An app with no tsconfig whose
 * layers are JavaScript is checked with `noImplicitAny` off. */
export function scaffoldConfig(app: string, gen: string, layerSources: readonly string[], notes: string[], ports: PortUse[] = []): object {
  const root = join(app, "tsconfig.json");
  const include = new Set<string>(["."]);
  const types = new Set<string>(["node"]);
  // A `types` name resolves from the folder of the config that lists it (its node_modules up the tree). One the
  // scaffold's folder does not reach (a layer's own bundler types, such as vite/client in the renderer's package) joins
  // as its declaration file instead.
  const addType = (name: string, config: string) => {
    if (types.has(name) || resolveTypeDirective(name, join(gen, "entry.ts")) !== null) { types.add(name); return; }
    const file = resolveTypeDirective(name, config);
    if (file !== null) include.add(toPosix(relative(gen, file)));
    else types.add(name);
  };
  const take = (file: string) => {
    const c = readConfig(file);
    if (!c) return;
    const dir = dirname(file);
    for (const inc of Array.isArray(c["include"]) ? c["include"] as unknown[] : []) if (typeof inc === "string") include.add(toPosix(relative(gen, resolve(dir, inc))));
    const t = (c["compilerOptions"] as { types?: unknown } | undefined)?.types;
    for (const name of Array.isArray(t) ? t : []) if (typeof name === "string") addType(name, file);
    return c;
  };
  const rootConfig = existsSync(root) ? take(root) : undefined;
  const covered = new Set<string>(rootConfig ? [root] : []);
  for (const ref of Array.isArray(rootConfig?.["references"]) ? rootConfig["references"] as { path?: unknown }[] : []) {
    if (typeof ref.path !== "string") continue;
    const p = resolve(app, ref.path);
    const cfg = existsSync(p) && statSync(p).isDirectory() ? join(p, "tsconfig.json") : p;
    take(cfg);
    covered.add(cfg);
  }
  types.add("electron");
  const forced: Record<string, unknown> = { noEmit: true, allowImportingTsExtensions: true };
  // Layers written to configs of their own.
  const rootOptions = rootConfig ? effectiveConfig(root).options : {};
  const merged: Record<string, unknown> = {};
  let paths: Record<string, string[]> | undefined;
  const lib = new Set<string>(Array.isArray(rootOptions["lib"]) ? rootOptions["lib"] as string[] : []);
  const conditions = new Set<string>(Array.isArray(rootOptions["customConditions"]) ? rootOptions["customConditions"] as string[] : []);
  const own = new Set<string>();
  for (const src of layerSources) {
    const cfg = sourceConfig(src);
    if (cfg !== null && !covered.has(cfg)) own.add(cfg);
  }
  for (const cfg of own) {
    const { options, include: inc } = effectiveConfig(cfg);
    const name = toPosix(relative(app, cfg));
    for (const i of inc ?? [dirname(cfg)]) include.add(toPosix(relative(gen, i)));
    for (const t of Array.isArray(options["types"]) ? options["types"] as unknown[] : []) if (typeof t === "string") addType(t, cfg);
    for (const l of Array.isArray(options["lib"]) ? options["lib"] as unknown[] : []) if (typeof l === "string") lib.add(l);
    for (const c of Array.isArray(options["customConditions"]) ? options["customConditions"] as unknown[] : []) if (typeof c === "string") conditions.add(c);
    if (options["paths"] && typeof options["paths"] === "object") {
      paths ??= { ...(rootOptions["paths"] as Record<string, string[]> | undefined) };
      for (const [key, targets] of Object.entries(options["paths"] as Record<string, string[]>)) {
        if (paths[key] === undefined) paths[key] = targets;
        else if (JSON.stringify(paths[key]) !== JSON.stringify(targets)) notes.push(`${name}: its paths entry "${key}" differs from the app's tsconfig, whose target the program keeps`);
      }
    }
    for (const k of LAYER_OPTIONS) {
      if (options[k] === undefined) continue;
      if (rootOptions[k] === undefined && merged[k] === undefined) merged[k] = options[k];
      else if ((rootOptions[k] ?? merged[k]) !== options[k]) notes.push(`${name}: its ${k} (${JSON.stringify(options[k])}) differs from the program's (${JSON.stringify(rootOptions[k] ?? merged[k])}), which it keeps`);
    }
    if (options["noImplicitAny"] === false) merged["noImplicitAny"] = false;
    const res = String(options["moduleResolution"] ?? "").toLowerCase(), rootRes = String(rootOptions["moduleResolution"] ?? "").toLowerCase();
    if (res === "bundler" && (rootRes === "node16" || rootRes === "nodenext")) { merged["moduleResolution"] = "bundler"; merged["module"] = "esnext"; }
  }
  // Typed ports of the packages the app installed (typed-ports.ts), unless the app maps the package itself.
  const skipped: PortSkip[] = [];
  const found = typedPortsFor(app, new Set(Object.keys(paths ?? (rootOptions["paths"] as Record<string, string[]> | undefined) ?? {})), skipped);
  for (const skip of skipped) notes.push(`${skip.port.name} ${skip.installed} keeps its npm build: ${skip.why}`);
  if (found.length > 0) {
    paths ??= { ...(rootOptions["paths"] as Record<string, string[]> | undefined) };
    for (const use of found) for (const [key, targets] of Object.entries(use.paths)) paths[key] ??= targets;
    ports.push(...found);
  }
  if (paths) merged["paths"] = paths;
  if (own.size > 0 && lib.size > 0) merged["lib"] = [...lib];
  if (conditions.size > 0 && own.size > 0) merged["customConditions"] = [...conditions];
  Object.assign(forced, merged, { types: [...types] });
  if (!rootConfig) {
    include.add(toPosix(relative(gen, app)));
    // An app written in JavaScript, with no tsconfig: checked as its bundler reads it, untyped imports and JSX allowed
    // (`noImplicitAny: false`; its stylesheets' side-effect imports have styles.d.ts).
    const loose = javaScriptApp(app, layerSources) ? { noImplicitAny: false } : {};
    return { compilerOptions: { target: "ES2024", module: "ESNext", moduleResolution: "Bundler", strict: true, skipLibCheck: true, ...loose, ...forced }, include: [...include] };
  }
  return { extends: importOf(gen, root), compilerOptions: forced, include: [...include] };
}

/** An app written in JavaScript with no tsconfig: its bundler's types are not in the program (a Vite app's
 * vite/client), so the scaffold declares what they would (styles.d.ts: stylesheets' side-effect imports, assets' URLs). */
function javaScriptApp(app: string, layerSources: readonly string[]): boolean {
  return !existsSync(join(app, "tsconfig.json")) && layerSources.some((s) => /\.[cm]?jsx?$/.test(s));
}

const VITE_CONFIGS = ["vite.config.ts", "vite.config.mts", "vite.config.cts", "vite.config.js", "vite.config.mjs", "vite.config.cjs"];
const ELECTRON_VITE_CONFIGS = VITE_CONFIGS.map((name) => `electron.${name}`);

/** The automatic JSX runtimes the app's bundler applies, as compile()'s `jsxRuntimes`: for each layer, the Vite config
 * nearest its source (up to the app) that uses @vitejs/plugin-react (or -swc), whose default runtime is React's
 * (`jsxImportSource` names another; `jsxRuntime: "classic"` has none), over that config's folder; else an
 * electron-vite config at the app's root that uses it, over the app. */
export function bundlerJsxRuntimes(app: string, layerSources: readonly string[], read: (file: string) => string | null =
  (file) => existsSync(file) ? readFileSync(file, "utf8") : null): { root: string; importSource: string; config: string }[] {
  const runtimeIn = (text: string): string | null => {
    if (!/["']@vitejs\/plugin-react(?:-swc)?["']/.test(text) || /jsxRuntime\s*:\s*["'`]classic["'`]/.test(text)) return null;
    return /jsxImportSource\s*:\s*["'`]([^"'`]+)["'`]/.exec(text)?.[1] ?? "react";
  };
  const found = new Map<string, { root: string; importSource: string; config: string }>();
  for (const source of layerSources) {
    for (let dir = dirname(source); dir === app || dir.startsWith(app + sep); dir = dirname(dir)) {
      const names = dir === app ? [...VITE_CONFIGS, ...ELECTRON_VITE_CONFIGS] : VITE_CONFIGS;
      const config = names.map((name) => join(dir, name)).find((file) => read(file) !== null);
      if (config === undefined) {
        if (dir === app) break;
        continue;
      }
      const importSource = runtimeIn(read(config) ?? "");
      if (importSource !== null && !found.has(dir)) found.set(dir, { root: dir, importSource, config });
      break;
    }
  }
  return [...found.values()];
}

/** The conditions the main process's packages resolve with (compile()'s `nodeResolutionConditions`), as the app's bundler
 * for it resolves them: electron-vite (its config at the app's root), or a Vite config nearest the main source that
 * builds for the server (`ssr`), resolve with Vite's server-side defaults, `module` then `node` (in a package's key
 * order); without one, the main process runs as Node resolves, `node`. `config`: the config that decided it. */
export function mainProcessConditions(app: string, mainSource: string, read: (file: string) => string | null =
  (file) => existsSync(file) ? readFileSync(file, "utf8") : null): { conditions: string[]; config: string | null } {
  for (let dir = dirname(mainSource); dir === app || dir.startsWith(app + sep); dir = dirname(dir)) {
    const electronVite = dir === app ? ELECTRON_VITE_CONFIGS.map((name) => join(dir, name)).find((file) => read(file) !== null) : undefined;
    if (electronVite !== undefined) return { conditions: ["module", "node"], config: electronVite };
    const vite = VITE_CONFIGS.map((name) => join(dir, name)).find((file) => read(file) !== null);
    if (vite !== undefined && /\bssr\s*:\s*(?:true\b|["'`])/.test(read(vite) ?? "")) return { conditions: ["module", "node"], config: vite };
    if (dir === app) break;
  }
  return { conditions: ["node"], config: null };
}

/** A file name from package.json's productName or name. */
function exeName(config: ElectronNativeConfig, pkg: { name?: string; productName?: string }): string {
  const raw = config.name ?? pkg.productName ?? pkg.name ?? "app";
  return String(raw).replace(/^@[^/]+\//, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|-+$/g, "") || "app";
}

/** Runs project-gen --electron --native. `compileExe` builds the scaffold's entry as an executable at the path given. */
export async function electronNativeGen(config: ElectronNativeConfig, compileExe: CompileExe, opts: { log?: (line: string) => void } = {}): Promise<ElectronNativeResult> {
  const t0 = Date.now();
  const log = opts.log ?? (() => {});
  const plan = planElectronApp(config, join(".scriptw", config.record ? "electron-native-record" : "electron-native"));
  const { pkg, out, layers, pageSourceFiles, notes } = plan;
  const app = realpathSync(plan.app);
  const electron = electronVersion(app) ?? String(plan.electron);
  for (const l of layers) log(`project-gen --electron --native: ${l.kind} ${l.source} -> ${l.output}`);
  const pack = electronPack();
  const hostLib = hostLibrary(config, pack);
  // The archive says how it was built; one from before that mark, by the folder it lies in.
  const hostBuild = hostArchiveBuild(hostLib) ?? (/[\\/]native[\\/]host[\\/]target[\\/]release[\\/]/.test(hostLib) ? "release" : null);
  if (config.compile?.["smallCode"] === true && hostBuild === "release") notes.push(`the host ${hostLib} is a release build: ${RELEASE_HOST_COST} (node native/host/scripts/build-electron-host.mjs --small, or a host pack built with --small)`);
  const hostLibWasm = hostLibraryWasm(config, pack);
  const hostLibNet = hostLibraryNet(config, pack, hostLibWasm);
  if (hostLibNet === undefined) notes.push("no host archive with the network (build it with node native/host/scripts/build-electron-host.mjs, or name it with hostLibNet or SCRIPTW_ELECTRON_HOST_LIB_NET): fetch of an http(s) URL fails unless the app's own host archive has it");
  const fromPack = pack !== undefined && hostLib.startsWith(pack.root + sep) ? pack : undefined;
  const linkArgs = hostLinkArgs(config, notes, fromPack);

  // The scaffold. Sources are named by their real paths: a module's import.meta.url on the native lane is its source
  // file, which the host maps back to the layer that file is.
  const gen = join(app, SCAFFOLD);
  rmSync(gen, { recursive: true, force: true });
  mkdirSync(gen, { recursive: true });
  // .scriptw holds only what the generator writes (the scaffold, and the default output): git leaves it out unless the
  // app's own .gitignore there says otherwise.
  const ignore = join(app, ".scriptw", ".gitignore");
  if (!existsSync(ignore)) writeFileSync(ignore, "*\n");
  const source = (l: ElectronLayer) => realpathSync(resolve(app, l.source));
  // The executable names sources as the build's source path map does (import.meta.url, module ids, stack frames), so
  // the registry does too: the host matches the two, and neither carries the build machine's paths.
  const pathMap = (config.compile?.["sourcePathPrefixMap"] as SourcePathPrefixMap | undefined) ?? sourcePathMap(app);
  // Text names no build folder, whatever map the app's URLs take; a map of the app's own with entries is its text's too.
  // With the text root, a source outside the mapped folders takes its text name under the root's URL (sourceSitePaths).
  const ownTextRoot = config.compile?.["sourceTextRoot"] as string | false | undefined;
  const textRoot = ownTextRoot === false ? null : ownTextRoot !== undefined ? resolve(ownTextRoot)
    : config.compile?.["sourcePathPrefixMap"] !== undefined && pathMap.length > 0 ? null : repositoryAround(join(app, "package.json"));
  const site = sourceSitePaths(pathMap, textRoot, (folder) => existsSync(join(folder, "package.json")));
  const main = layers.find((l) => l.kind === "main")!;
  // The stylesheets of each renderer's lazy chunks load with its script: one list per page.
  const lazyStyles = new Map<string, { href: string; file: string }[]>();
  const stylesOf = (l: ElectronLayer): { href: string; file: string }[] => {
    if (l.kind !== "renderer") return [];
    const html = l.page ? pageSourceFiles.get(l.page) : builtPage(source(l));
    if (html === undefined || lazyStyles.has(html)) return [];
    const styles = lazyStylesheets(html);
    lazyStyles.set(html, styles);
    if (styles.length > 0) log(`project-gen --electron --native: ${toPosix(relative(app, html))} loads its lazy chunks' stylesheets at start (${styles.map((c) => `${c.href} ${statSync(c.file).size} B`).join(", ")})`);
    return styles;
  };
  const lines = [
    HEADER.trimEnd(),
    // The helpers the layers below use (filled in once they are written): an app's tsconfig may refuse unused imports.
    "",
    `configure({ name: ${str(String(pkg.name ?? exeName(config, pkg)))}, version: ${str(String(pkg.version ?? "0.0.0"))}, electron: ${str(electron)}, main: ${str(main.output)}, mainSource: ${str(site(source(main)))}${config.testHooks === true ? ", testHooks: true" : ""} });`,
  ];
  // A preload or page script Node runs as CommonJS (`.cjs`, or a `.js` file with no ES module syntax outside a
  // "type": "module" package: Electron's documented `const { contextBridge } = require("electron")` preload) loads
  // through a require, as Electron loads it: a program's CommonJS module has no namespace an import() could answer.
  const commonJs = new Set(layers.filter((l) => (l.kind === "preload" || l.kind === "renderer") && !nodeRunsAsEsm(source(l))));
  if (commonJs.size > 0) lines.push(`import { createRequire } from "node:module";`, `const requireLayer = createRequire(import.meta.url);`);
  for (const [k, l] of layers.entries()) {
    if (l.kind === "main") continue;
    const src = source(l);
    if (l.kind === "preload" || l.kind === "renderer") {
      const styles = stylesOf(l).map((c) => c.href);
      const load = styles.length === 0 ? "" : `for (const href of ${JSON.stringify(styles)}) { const link = document.createElement("link"); link.rel = "stylesheet"; link.href = href; document.head.append(link); } `;
      const run = commonJs.has(l) ? `requireLayer(${str(importOf(gen, src))});` : `await import(${str(importOf(gen, src))});`;
      lines.push(`registerPage(${str(l.kind)}, ${str(l.output)}, ${str(site(src))}, ${str(l.url ?? l.page ?? "")}, async () => { ${load}${run} });`);
      continue;
    }
    // A child layer is a worker piece; its wrapper's file stem names the piece, so each is its own.
    const wrapper = `scriptw_child_${k}.ts`;
    writeFileSync(join(gen, wrapper), `${HEADER}// The ${l.kind} layer ${l.output}: its parent's messages reach the app's port (process.parentPort, parentPort).\n` +
      `import { toPort } from "scriptw:electron-native";\nimport ${str(importOf(gen, src))};\nself.onmessage = (e: MessageEvent) => toPort(e.data);\n`);
    lines.push(`registerChild(${str(l.kind)}, ${str(l.output)}, ${str(site(src))}, "", (id: number) => {`,
      `  const w = new Worker(new URL(${str(`./${wrapper}`)}, import.meta.url));`,
      `  w.onmessage = (e: MessageEvent) => fromChild(id, e.data);`,
      `  w.onerror = (e: ErrorEvent) => childError(id, String(e.message));`,
      `  return w;`,
      `});`);
  }
  // What the windows' scripts reach, packages included: the stylesheets they import and the workers packages start.
  const paths = (() => { const c = pageProgramConfig(source(main)); return c ? configPathsMap(c) : null; })();
  const reached = (scripts: readonly string[]) => pageModules(scripts, (from, spec) => (/[\\/]node_modules[\\/]/.test(from) ? null : programModule(from, spec, paths)));
  const started = packageWorkers(reached(layers.filter((l) => l.kind === "preload" || l.kind === "renderer").map(source)));
  const asked = new Set(config.packageWorkers ?? []);
  for (const w of started.workers) {
    const stem = basename(w.source, extname(w.source)), where = `${toPosix(relative(app, w.file))}:${w.line}`;
    if (!asked.delete(stem)) { notes.push(`no worker ${toPosix(relative(app, w.source))}: ${where} starts it; add ${str(stem)} to "packageWorkers" if the app uses it`); continue; }
    // The package's URL names the worker by its file name, as the host finds a piece: a module of that name runs it, and
    // this function, which nothing calls, names the module for the compiler's scan.
    writeFileSync(join(gen, `${stem}.ts`), `${HEADER}import ${str(importOf(gen, w.source))};\n`);
    lines.push(`export const ${stem.replace(/[^A-Za-z0-9]/g, "_")}_worker = (): Worker => new Worker(new URL(${str(`./${stem}.ts`)}, import.meta.url), { type: "module" });`);
  }
  for (const stem of asked) notes.push(`packageWorkers: no package the windows' scripts reach starts a worker named ${stem}`);
  for (const b of started.blobs) notes.push(`${toPosix(relative(app, b.file))}:${b.line} starts a worker from a blob URL, whose code is text and can't be compiled: start it with new Worker(new URL("./worker.js", import.meta.url), { type: "module" })`);
  const children = layers.some((l) => l.kind !== "main" && l.kind !== "preload" && l.kind !== "renderer");
  const pageLayers = layers.some((l) => l.kind === "preload" || l.kind === "renderer");
  const helpers = ["configure", ...(pageLayers ? ["registerPage"] : []), ...(children ? ["registerChild", "fromChild", "childError"] : [])];
  lines[1] = `import { ${helpers.join(", ")} } from "scriptw:electron-native";`;
  writeFileSync(join(gen, "layers.ts"), lines.join("\n") + "\n");
  writeFileSync(join(gen, "entry.ts"), `${HEADER}import "./layers.ts";\nimport ${str(importOf(gen, source(main)))};\n`);
  writeFileSync(join(gen, "host.d.ts"), `${HEADER}declare module "scriptw:electron-native" {
  /** The app's identity and its main process's file (in the output tree, and the source it was compiled from); testHooks:
   * a test build, whose host honours its test variables. */
  export function configure(app: { name: string; version: string; electron: string; main: string; mainSource: string; testHooks?: boolean }): void;
  /** A window's layer: a preload, or a page's script (\`page\` names its HTML in the output tree, or the URL it is served at). */
  export function registerPage(kind: string, output: string, source: string, page: string, load: () => Promise<void>): void;
  /** A child layer (a utility process, a worker thread): its loader starts its thread. */
  export function registerChild(kind: string, output: string, source: string, page: string, load: (id: number) => Worker): void;
  export function fromChild(id: number, data: unknown): void;
  export function childError(id: number, message: string): void;
  export function toPort(data: unknown): void;
  /** Keeps the module untyped on the native lane, so its functions take compiled callbacks. */
  export const abi: number;
}
`);
  const stylesDts = join(gen, "styles.d.ts");
  if (javaScriptApp(app, layers.map(source))) {
    const assets = ["svg", "png", "jpg", "jpeg", "gif", "webp", "avif", "ico", "bmp", "mp3", "wav", "ogg", "flac", "aac", "m4a", "mp4", "webm", "woff", "woff2", "ttf", "otf"];
    writeFileSync(stylesDts, `${HEADER}// What the bundler's types would declare: a stylesheet's side-effect import (\`import "./index.css"\`), and an
// asset's URL (\`import logo from "./logo.svg"\`).
declare module "*.css";
${assets.map((e) => `declare module "*.${e}" {\n  const url: string;\n  export default url;\n}`).join("\n")}
`);
  }
  else rmSync(stylesDts, { force: true });
  const ports: PortUse[] = [];
  writeFileSync(join(gen, "tsconfig.json"), JSON.stringify(scaffoldConfig(app, gen, layers.map(source), notes, ports), null, 2) + "\n");
  for (const use of ports) log(`project-gen --electron --native: ${use.port.name} ${use.installed} builds from its typed port: ${use.port.what}`);

  // A previous run's output is replaced; any other non-empty directory is refused.
  if (existsSync(out) && readdirSync(out).length > 0) {
    if (!existsSync(join(out, ELECTRON_REPORT))) throw new Error(`project-gen --electron --native: ${out} is not empty and was not written by project-gen --electron`);
    rmSync(out, { recursive: true, force: true });
  }
  mkdirSync(out, { recursive: true });
  const written: string[] = [];
  const name = exeName(config, pkg);
  // The same folder for every build of this app (build-folder.ts), so an unchanged app's build is restored from the
  // compiler's executable cache rather than compiled again.
  const folder = claimBuildFolder(app, name);
  const tmp = folder.dir;
  let executable: string;
  let programAssets: readonly string[] = [];
  let fences: PartialFence[] = [];
  try {
    const tc = Date.now();
    // An app written in JavaScript is untyped code through and through (its packages too): `any` compiles as a dynamic
    // value (native any, the LLVM lane's SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY), as the generator's own tests build.
    const untyped = javaScriptApp(app, layers.map(source));
    const jsxRuntimes = bundlerJsxRuntimes(app, layers.map(source));
    // The main process's packages resolve as its bundler resolves them, else as Node does.
    const mainConditions = mainProcessConditions(app, source(main));
    log(`project-gen --electron --native: the main process resolves packages ${mainConditions.config === null ? "as Node does" : `as Vite's server-side build does (${toPosix(relative(app, mainConditions.config))})`}: ${mainConditions.conditions.join(", ")}`);
    for (const r of jsxRuntimes) log(`project-gen --electron --native: JSX under ${toPosix(relative(app, r.root)) || "."} compiles with ${r.importSource}'s automatic runtime (${toPosix(relative(app, r.config))})`);
    const llvmAny = process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"];
    if (untyped) process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
    const r = await Promise.resolve(compileExe(join(gen, "entry.ts"), join(tmp, name), {
      outputKind: "exe", backend: "llvm", browser: true, dynModel: "native", nodeHost: true,
      ...(untyped ? { experimentalTsNativeAny: true } : {}),
      // Node's builtins compile against scriptw's own Node library; the layer serves `electron`, and worker_threads,
      // whose Worker starts a registered layer's thread.
      nodeBuiltins: "native",
      // node:sqlite is the host's, over the system's SQLite library, which it opens when the app opens a database.
      hostModules: ["electron", "node:worker_threads", "node:sqlite", ...(config.hostModules ?? [])],
      // executeJavaScript runs no source on the host (no JavaScript engine): a call it cannot serve fails the build.
      hostCallChecks: [EXECUTE_JAVASCRIPT_CHECK],
      hostLib, ...(hostLibWasm ? { hostLibWasm } : {}), ...(hostLibNet ? { hostLibNet } : {}), explainHost: true, ...(linkArgs ? { hostLinkArgs: linkArgs } : {}),
      sourcePathPrefixMap: pathMap,
      ...(textRoot === null ? {} : { sourceTextRoot: textRoot }),
      // The executable has no JavaScript engine to run a package's shipped JavaScript in: every npm package the layers
      // import compiles as program modules (--npm-static auto). A package that fails its bar falls back to the engine,
      // which the host does not link (undefined scr_island_* symbols).
      npmStatic: "auto",
      // A page has no `process` unless the main process gives it Node, so a package that looks for it takes its browser path.
      ...(givesPagesNode(source(main)) ? {} : { processModules: layers.filter((l) => l.kind !== "renderer").map(source) }),
      // A layer the app's bundler writes as CommonJS (electron-vite's `index.cjs`, or `.js` in a package that is not
      // "type": "module") defines __dirname and __filename in its ES module sources, as the bundle does.
      ...(() => {
        const cjs = layers.filter((l) => l.kind !== "renderer" && (extname(l.output) === ".cjs" || (extname(l.output) === ".js" && (pkg as { type?: string }).type !== "module")));
        return cjs.length > 0 ? { bundledCjsModules: cjs.map(source) } : {};
      })(),
      ...(config.record ? { profileRecord: true, profileRoot: app } : config.profile !== undefined ? { profile: resolve(app, config.profile) } : {}),
      // project-gen and migrate come first on every codebase: the build runs the migration rules unless the config says
      // not to (a recording or profile build reads its own overlay instead).
      ...(config.migrate === false || config.record || config.profile !== undefined ? {} : { migrate: config.migrate ?? "exact" }),
      // The main process and the child layers are Node: a package's exports answer their modules with Node's conditions
      // (`node`; `module` too where Vite builds them), as Node and the app's bundler for them do; a page's and its
      // preload's modules keep the page bundler's (`browser`, `module`), as electron-vite builds a preload.
      nodeResolutionModules: layers.filter((l) => l.kind !== "renderer" && l.kind !== "preload").map(source),
      nodeResolutionConditions: mainConditions.conditions,
      // The main process and the child layers call Node's fetch; a page's, and its preload's, is held to CORS.
      nodeFetchModules: { from: layers.filter((l) => l.kind !== "renderer" && l.kind !== "preload").map(source), except: layers.filter((l) => l.kind === "renderer" || l.kind === "preload").map(source) },
      // JSX the app's bundler compiles with an automatic runtime (its Vite config's React plugin) compiles with that runtime.
      ...(jsxRuntimes.length > 0 ? { jsxRuntimes: jsxRuntimes.map(({ root, importSource }) => ({ root, importSource })) } : {}),
      ...config.compile,
      // A production build, as the app's bundler makes one: packages keep their production branch (React's entry
      // picks its build by process.env.NODE_ENV, which a page with no Node has no other way to read). The config's own
      // define adds to it.
      define: { "process.env.NODE_ENV": JSON.stringify("production"), ...(config.compile?.["define"] as Record<string, string> | undefined) },
    })).finally(() => {
      if (untyped && llvmAny === undefined) delete process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"];
      else if (untyped) process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = llvmAny;
    });
    // What the build decided on its own (page workers compiled one piece each, and why): kept with the run's notes, and
    // said at once when the build fails, since the run's notes are said at its end.
    for (const n of r.notes ?? []) if (!notes.includes(n)) notes.push(n);
    if (!r.ok) {
      for (const n of r.notes ?? []) log(`project-gen --electron --native: note: ${n}`);
      throw new Error(`project-gen --electron --native: the app did not compile${r.message ? `: ${r.message}` : ""}`);
    }
    programAssets = r.assets ?? [];
    // A build that says which workers it has (compile: { workerPieces }) leaves the others out: said here, with the code
    // that asks for each, since the app otherwise learns it when that code runs ("Worker is not a constructor").
    const pieces = (config.compile as { workerPieces?: readonly { name: string }[] } | undefined)?.workerPieces;
    for (const w of pieces === undefined ? [] : pageWorkerPieces(join(gen, "entry.ts"))) {
      if (pieces!.some((p) => p.name === w.name)) continue;
      notes.push(`no worker ${relative(app, w.source)}: this build leaves it out, and ${relative(app, w.asked.file)}:${w.asked.line} starts it`);
    }
    // A partial build (compile: { partial: true }) went on past refusals: each fenced function throws its refusal where
    // it runs. Said here and kept in the report, since the build's own list is written beside a temporary output.
    // The migration's list, written beside the temporary output: kept in the output folder and counted here.
    const manifest = `${join(tmp, name)}.migrate.json`;
    if (existsSync(manifest)) {
      const m = JSON.parse(readFileSync(manifest, "utf8")) as { level: string; applied: { rule: string }[]; notApplied: unknown[] };
      copyFileSync(manifest, join(out, "migrate.json"));
      written.push(join(out, "migrate.json"));
      const rules = [...new Set(m.applied.map((e) => e.rule))];
      log(`project-gen --electron --native: migrate ${m.level}: ${m.applied.length} edit${m.applied.length === 1 ? "" : "s"} applied${rules.length ? ` (${rules.join(", ")})` : ""}, ${m.notApplied.length} not applied (migrate.json)`);
    }
    fences = r.fences ?? [];
    for (const f of fences) log(`project-gen --electron --native: fenced ${f.kind} ${f.name} (${f.module ?? relative(app, f.file)}:${f.line}): ${f.code} ${f.message}`);
    for (const line of deferredRefusalLines(app, r.deferred ?? [])) log(line);
    const built = r.binaryPath ?? join(tmp, name);
    executable = join(out, name + extname(built));
    copyFileSync(built, executable);
    chmodSync(executable, 0o755);
    written.push(executable);
    log(`project-gen --electron --native: compiled ${layers.length} layers into ${relative(process.cwd(), executable)} (${statSync(executable).size} B, ${Date.now() - tc} ms)`);
  } finally { folder.release(); }

  // Pages: the compiled scripts are part of the executable; the page keeps its markup, styles and other local files.
  const pages: string[] = [];
  /** The stylesheets some layers' scripts import, as one sheet beside `beside`: its name, or null without any. */
  const styles = (from: readonly ElectronLayer[], beside: string): string | null => {
    const found = pageStyles(reached(from.map(source)), app), folder = join(out, dirname(beside));
    for (const n of found.notes) if (!notes.includes(n)) notes.push(n);
    if (found.sheets.length === 0) return null;
    const name = `${basename(beside, extname(beside))}.scriptw.css`;
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, name), found.css);
    written.push(join(folder, name));
    for (const f of found.files) { copyFileSync(f.source, join(folder, f.name)); written.push(join(folder, f.name)); }
    log(`project-gen --electron --native: ${found.sheets.length} imported stylesheet${found.sheets.length === 1 ? "" : "s"} in ${toPosix(join(dirname(beside), name))}`);
    return name;
  };
  for (const [page, src] of pageSourceFiles) {
    const ours = new Set(layers.filter((l) => l.kind === "renderer" && l.page === page).map((l) => l.output));
    let html = readFileSync(src, "utf8");
    for (const s of pageScripts(html)) if (ours.has(scriptOutput(page, s.src))) html = html.replace(s.tag, "");
    const target = join(out, page);
    mkdirSync(dirname(target), { recursive: true });
    const linked = styles(layers.filter((l) => l.kind === "renderer" && l.page === page), page);
    if (linked !== null) {
      const link = `<link rel="stylesheet" href="./${linked}">`;
      html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${link}\n$&`) : `${link}\n${html}`;
    }
    writeFileSync(target, html);
    written.push(target);
    pages.push(page);
    const lazy = (lazyStyles.get(src) ?? []).map((c) => c.href);
    for (const ref of [...[...html.matchAll(/\b(?:href|src)\s*=\s*["']([^"'#?]+)["']/gi)].map((m) => m[1]!), ...lazy]) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith("/")) continue;
      const from = resolve(dirname(src), ref);
      // A linked stylesheet's own files come along: what its url()s and @imports name beside it.
      for (const file of [ref, ...(extname(from) === ".css" ? sheetReferences(from).map((f) => posix.join(posix.dirname(ref), f)) : [])]) {
        const beside = resolve(dirname(src), file), to = join(out, posix.normalize(posix.join(posix.dirname(page), file)));
        if (existsSync(to) || !existsSync(beside) || !statSync(beside).isFile()) continue;
        mkdirSync(dirname(to), { recursive: true });
        copyFileSync(beside, to);
        written.push(to);
      }
    }
  }
  // A page the app serves itself: the app links the sheet.
  const served = layers.filter((l) => l.kind === "renderer" && l.url !== undefined);
  for (const l of served) {
    const name = styles([l], l.output);
    if (name !== null) notes.push(`${l.source} imports stylesheets: link ${posix.join(posix.dirname(l.output), name)} from the page at ${l.url}`);
  }

  // Assets: each file the program reaches by URL, at its mapped path under <out>, where the host reads that URL.
  const assets: ElectronNativeResult["assets"] = [];
  const unshipped: string[] = [];
  for (const file of programAssets) {
    const mapped = shippedAssetPath(site(file));
    if (mapped === null) { unshipped.push(site(file)); continue; }
    const to = join(out, mapped);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(file, to);
    written.push(to);
    assets.push({ file: `/${mapped}`, bytes: statSync(to).size });
  }
  if (assets.length > 0) log(`project-gen --electron --native: shipped ${assets.length} asset${assets.length === 1 ? "" : "s"} the program reaches by URL (${assets.reduce((n, a) => n + a.bytes, 0)} B)`);
  // A file the source path map leaves without an absolute path (`~/...`) has a URL no document root holds.
  if (unshipped.length > 0) notes.push(`${unshipped.length} asset${unshipped.length === 1 ? "" : "s"} not shipped: the source path map gives no absolute path for ${unshipped.join(", ")} (map its folder with sourcePathPrefixMap)`);

  // WebAssembly: the app's modules shipped at their paths, and they and the .wasm assets precompiled for this machine
  // (the runtime-only host runs precompiled modules alone; a JIT host takes either).
  const wasm: ElectronNativeResult["wasm"] = [];
  const wasmFiles = appWasmFiles(app, out, config.wasm ?? []);
  // Each module once, by its real path: the app's by their paths relative to it, the assets by their mapped paths.
  const precompile = new Map<string, string>();
  for (const f of wasmFiles) precompile.set(realpathSync(join(app, f)), f);
  for (const file of programAssets) {
    if (!file.endsWith(".wasm")) continue;
    const real = realpathSync(file);
    if (!precompile.has(real)) precompile.set(real, site(file));
  }
  if (precompile.size > 0) {
    const outside = wasmFiles.filter((f) => f.startsWith("../"));
    // A config.wasm file outside the app has no path in the output; it is precompiled, and found by its bytes.
    if (outside.length > 0) notes.push(`${outside.length} config.wasm file${outside.length === 1 ? " is" : "s are"} outside the app: precompiled, not copied (${outside.join(", ")})`);
    for (const f of wasmFiles) {
      if (f.startsWith("../")) continue;
      const to = join(out, f);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(app, f), to);
      written.push(to);
    }
    const aot = wasmPrecompiler(config, pack);
    const modules = [...precompile];
    if (aot === undefined) {
      notes.push(`${modules.length} .wasm file${modules.length === 1 ? "" : "s"} not precompiled: no scriptc-wasm-aot (node native/host/scripts/build-electron-host.mjs builds it, and a host pack with the Electron set carries it; or name it with wasmPrecompiler or SCRIPTW_WASM_AOT), so only a host with its JIT runs them`);
    } else {
      const dir = join(out, "scriptw-wasm");
      const r = spawnSync(aot, ["--out", dir, ...modules.map(([real]) => real)], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`project-gen --electron --native: scriptc-wasm-aot failed: ${(r.stderr || r.stdout || String(r.error)).trim()}`);
      const lines = r.stdout.split("\n").filter((l) => l.startsWith("{"));
      for (const [i, line] of lines.entries()) {
        const m = JSON.parse(line) as { key: string; artifact: string; bytes: number; artifactBytes: number };
        const label = modules[i]![1];
        wasm.push({ file: label, key: m.key, bytes: m.bytes, artifactBytes: m.artifactBytes });
        written.push(m.artifact);
        log(`project-gen --electron --native: precompiled ${label} (${m.bytes} B) -> scriptw-wasm/${basename(m.artifact)} (${m.artifactBytes} B)`);
      }
    }
    if (hostLibWasm === undefined) {
      notes.push(config.wasmJit === true
        ? "the app ships .wasm files but there is no host archive with WebAssembly's JIT (build it with node native/host/scripts/build-electron-host.mjs --wasm=jit, or name it with hostLibWasm or SCRIPTW_ELECTRON_HOST_LIB_WASM_JIT)"
        : "the app ships .wasm files but there is no host archive with WebAssembly (build it with node native/host/scripts/build-electron-host.mjs, or name it with hostLibWasm or SCRIPTW_ELECTRON_HOST_LIB_WASM)");
    }
  }

  // The app's extra resources (electron-builder's extraResources, Forge's extraResource), where process.resourcesPath
  // finds them: beside the executable, and in Contents/Resources once bundled (todometer's MCP server script).
  const extraResources = copyExtraResources(app, out, extraResourcesOf(pkg as Record<string, unknown>, notes), notes);
  for (const name of extraResources) written.push(join(out, name));
  if (extraResources.length > 0) log(`project-gen --electron --native: shipped the app's extra resources: ${extraResources.join(", ")}`);

  let executableBytes = statSync(executable).size;
  if (config.record) {
    const dir = mkdtempSync(join(tmpdir(), "scriptw-electron-record-"));
    try {
      const sessions = config.record === true ? [{}] : config.record.sessions;
      if (config.record === true) log(`project-gen --electron --native: the app is open to be used; quit it to write the profile`);
      sessions.forEach((s: { env?: Record<string, string>; args?: string[]; ms?: number }, i) => {
        const before = readdirSync(dir).length;
        spawnSync(executable, s.args ?? [], { env: { ...process.env, ...s.env, SCRIPTC_PROFILE_OUT: dir }, stdio: "ignore", ...(s.ms !== undefined ? { timeout: s.ms, killSignal: "SIGKILL" as const } : {}) });
        if (readdirSync(dir).length === before) notes.push(`record: session ${i + 1} wrote no counts (it was ended before it quit, or it failed)`);
      });
      const runs = readdirSync(dir).flatMap((f) => readFunctionCounts(readFileSync(join(dir, f), "utf8")));
      if (runs.length === 0) throw new Error("project-gen --electron --native: no session wrote its counts, so there is no profile");
      const { path, functions } = writeFunctionProfile(resolve(app, config.profile ?? join(".scriptw", "gen")), app, runs);
      written.push(path);
      log(`project-gen --electron --native: ${functions.filter((f) => f.hot).length} of ${functions.length} functions are hot (${relative(process.cwd(), path)})`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  const program = readFileSync(executable);
  // Modules the program carries as base64 text, found by their bytes like the others. One the precompiler refuses (a
  // proposal it does not know) is named: compiling it fails in the app, which may have another way.
  const embedded = embeddedWasmModules(program);
  if (embedded.length > 0) {
    const aot = wasmPrecompiler(config, pack);
    if (aot === undefined) notes.push(`${embedded.length} WebAssembly module${embedded.length === 1 ? "" : "s"} in the program's own text not precompiled: no scriptc-wasm-aot (node native/host/scripts/build-electron-host.mjs builds it)`);
    const dir = mkdtempSync(join(tmpdir(), "scriptw-embedded-wasm-"));
    try {
      for (const bytes of aot === undefined ? [] : embedded) {
        const key = createHash("sha256").update(bytes).digest("hex"), file = join(dir, `${key}.wasm`), label = `embedded module ${key.slice(0, 12)}`;
        if (wasm.some((m) => m.key === key)) continue;
        writeFileSync(file, bytes);
        const r = spawnSync(aot!, ["--out", join(out, "scriptw-wasm"), file], { encoding: "utf8" });
        const line = r.stdout?.split("\n").find((l) => l.startsWith("{"));
        if (r.status !== 0 || line === undefined) { notes.push(`${label} (${bytes.length} B) not precompiled: ${(r.stderr || r.stdout || String(r.error)).trim()}`); continue; }
        const m = JSON.parse(line) as { key: string; artifact: string; bytes: number; artifactBytes: number };
        wasm.push({ file: label, key: m.key, bytes: m.bytes, artifactBytes: m.artifactBytes });
        written.push(m.artifact);
        log(`project-gen --electron --native: precompiled ${label} (${m.bytes} B) -> scriptw-wasm/${basename(m.artifact)} (${m.artifactBytes} B)`);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  const buildPaths = hostBuildPaths(program, homedir());
  if (buildPaths.length > 0) notes.push(`the host in this executable names the machine it was built on (rebuild it with node native/host/scripts/build-electron-host.mjs): ${buildPaths.join(", ")}`);
  const appPaths = config.compile?.["optimization"] === "dev" ? [] : appBuildPaths(program, homedir());
  if (appPaths.length > 0) notes.push(`this executable names ${appPaths.length} path${appPaths.length === 1 ? "" : "s"} in your home folder (the app's file: URLs, through compile.sourcePathPrefixMap, or a value the build put in): ${appPaths.slice(0, 3).join(", ")}`);
  // The macOS bundle: everything written so far moves into <out>/<productName>.app, the report stays beside it.
  let bundle: string | undefined;
  if (config.bundle === true) {
    if (process.platform !== "darwin") notes.push(`bundle: an .app is a macOS bundle; on ${process.platform} the output stays a bare executable`);
    else {
      const b = writeMacBundle({ app, out, executable, pkg, icon: config.icon, signIdentity: config.signIdentity, entitlements: config.entitlements, strip: config.strip, resources: extraResources, notes });
      bundle = b.bundle;
      for (let i = 0; i < written.length; i++) written[i] = b.moved(written[i]!);
      executable = b.executable;
      executableBytes = statSync(executable).size;
      written.push(...b.written, ...(b.unstripped !== undefined ? [b.unstripped] : []));
      log(`project-gen --electron --native: bundled ${relative(process.cwd(), bundle)} (${b.identity === "-" ? "ad-hoc signature" : `signed by ${b.identity}`})`);
    }
  }
  const report = {
    schema: REPORT_SCHEMA, electron,
    executable: { file: relative(out, executable).split(sep).join("/"), bytes: executableBytes },
    ...(bundle !== undefined ? { bundle: basename(bundle) } : {}),
    host: { archive: basename(hostLib), ...(hostLibWasm ? { wasmArchive: basename(hostLibWasm) } : {}), ...(hostLibNet ? { netArchive: basename(hostLibNet) } : {}), ...(config.wasmJit === true ? { wasmJit: true } : {}), ...(fromPack ? { fromHostPack: true } : {}) },
    ...(wasm.length > 0 ? { wasm } : {}),
    ...(assets.length > 0 ? { assets } : {}),
    layers: layers.map((l) => ({ kind: l.kind, source: l.source, output: l.output, ...(l.page ? { page: l.page } : {}) })),
    pages, notes,
    ...(fences.length > 0 ? { fences: fences.map((f) => ({ kind: f.kind, name: f.name, file: toPosix(relative(app, f.file)), line: f.line, code: f.code, message: f.message })) } : {}),
  };
  writeFileSync(join(out, ELECTRON_REPORT), JSON.stringify(report, null, 2) + "\n");
  written.push(join(out, ELECTRON_REPORT));
  for (const n of notes) log(`project-gen --electron --native: note: ${n}`);
  log(`project-gen --electron --native: wrote ${relative(process.cwd(), out) || "."} (${executableBytes} B executable, ${pages.length} page${pages.length === 1 ? "" : "s"}${fences.length > 0 ? `, ${fences.length} fence${fences.length === 1 ? "" : "s"}` : ""}) in ${Date.now() - t0} ms`);
  return { out, executable, ...(bundle !== undefined ? { bundle } : {}), executableBytes, electron, layers, pages, notes, written, wasm, assets, fences, ms: Date.now() - t0 };
}
