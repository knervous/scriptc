/* scriptw project-gen --electron: an Electron app whose own code ships compiled.
 *
 * Every layer of the app (the main process, its utility processes and worker threads, each window's preload and each
 * page's scripts) is compiled to a WasmGC module, and the output directory is the app to package: per layer a loader
 * where the app expects that layer's script, the compiled module (beside an ES module loader, or inlined where the
 * layer must be one script), the host runtime once per realm kind, the pages, and a package.json. The loaders are
 * generic: they name no app code, and differ only in the file they load and the realm they run in. What is left as
 * JavaScript is listed in <out>/scriptw-electron.json: the loaders, the host runtime, and npm packages a layer imports
 * that are not compiled in (they stay Node's or the page's to load).
 *
 * The layers come from the main process's source: utilityProcess.fork(...) and new Worker(...) targets, each
 * BrowserWindow's webPreferences.preload, and each loadFile(...) page's <script src> entries. A path is the string
 * literals of its expression joined (join(__dirname, "..", "preload", "index.js") is ../preload/index.js), relative to
 * the main script's directory, or to the app's root when the expression calls app.getAppPath(). A script's source is
 * the TypeScript file at the same path relative to the main source (worker.js -> worker.ts), else the one file of that
 * name under the app. `layers` in the config replaces the detection.
 *
 * Realms (ELECTRON.md in benchmarks/intrinsics): main, utility processes and worker threads are Node realms, built with
 * the Node host realm (nodeHost: Node's globals and builtins are the host's) and `electron` as a host module, and
 * loaded by an ES module loader beside their .wasm. A preload is a Node realm too, but a sandboxed one: `process` and
 * `require` are its wrapper's parameters, not globals, and it can load no other file, so the host runtime and the
 * module are inlined into it. A page script is a web realm, loaded from file:// where fetch cannot read the .wasm, so
 * its module is inlined and the page loads the host runtime once (scriptw-host.js) before it.
 *
 * Values cross to Electron as plain copies (the host's values: "copy"): Electron's native bindings refuse the proxies
 * compiled arrays and records cross as otherwise (IsArray fails, option conversion breaks, structured clone fails). */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type ts from "typescript5";
import type { PartialFence } from "../partial/partial.js";
import { pagePackages } from "./page-packages.js";

const require = createRequire(import.meta.url);
let tsModule: typeof ts | undefined;
const typescript = (): typeof ts => tsModule ??= require("typescript5") as typeof ts;

export const ELECTRON_REPORT = "scriptw-electron.json";
const REPORT_SCHEMA = "scriptw-electron/1";
const SOURCE_EXTS = [".ts", ".mts", ".cts", ".tsx", ".js", ".mjs", ".cjs", ".jsx"];

export type ElectronLayerKind = "main" | "utility" | "worker" | "preload" | "renderer";

export interface ElectronLayer {
  kind: ElectronLayerKind;
  /** The layer's entry source (TypeScript or JavaScript), relative to the app. */
  source: string;
  /** Where the app loads the layer's script from, relative to the output directory. */
  output: string;
  /** A renderer's page, relative to the output directory. */
  page?: string;
  /** A renderer whose page the app serves itself (protocol.handle) and loads with loadURL: the URL, or a prefix of the
   * URLs, its page is loaded at (`app://main/`). Its scripts are this layer, compiled; the page's own script tags are
   * not run. The native lane only. */
  url?: string;
}

export interface ElectronGenConfig {
  /** The app's directory (its package.json). */
  app: string;
  /** The main process's source (default: package.json's main when it is TypeScript; else src/main.ts, src/main/index.ts,
   * electron/main.ts, main.ts, or package.json's main with its build directory replaced by src/). */
  main?: string;
  /** The output directory: the app to package (default <app>/.scriptw/electron). */
  out?: string;
  /** The layers, replacing the detection (the main layer included). */
  layers?: ElectronLayer[];
  /** The Electron major the app ships (default: the app's installed electron package). */
  electron?: number;
  /** Compile options for every layer (npmStatic, conditions, migrate, ...). */
  compile?: Record<string, unknown>;
  /** Partial builds (default true): code the compiler refuses is fenced (it throws if reached), listed per layer. */
  partial?: boolean;
  /** npm packages the Node realms leave to Node's require, beside electron. */
  hostModules?: string[];
}

export interface ElectronLayerResult extends ElectronLayer {
  wasmBytes: number;
  loaderBytes: number;
  fences: PartialFence[];
  /** Modules the layer imports that stay JavaScript (Node builtins and electron excluded). */
  javascript: string[];
  ms: number;
}

export interface ElectronGenResult {
  out: string;
  electron: number;
  layers: ElectronLayerResult[];
  runtime: { file: string; bytes: number }[];
  notes: string[];
  written: string[];
}

export type CompileLayer = (entry: string, outPath: string, options: Record<string, unknown>) =>
  Promise<{ ok: boolean; message?: string; fences?: PartialFence[] }>;

const toPosix = (p: string) => p.split(sep).join("/");

/** The app's installed electron package's version. */
export function electronVersion(app: string): string | undefined {
  try {
    const pkg = createRequire(join(app, "package.json")).resolve("electron/package.json");
    const version = JSON.parse(readFileSync(pkg, "utf8")).version;
    return typeof version === "string" ? version : undefined;
  } catch { return undefined; }
}

/** The app's Electron major, from its installed electron package. */
function electronMajor(app: string): number | undefined {
  const major = Number(String(electronVersion(app)).split(".")[0]);
  return Number.isInteger(major) && major > 0 ? major : undefined;
}

/** Source files under the app, skipping node_modules, dot directories and the output directory. */
function appFiles(app: string, out: string): string[] {
  const files: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 8) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules" && !e.name.startsWith(".") && resolve(p) !== out) walk(p, depth + 1); }
      else if (e.isFile()) files.push(p);
    }
  };
  walk(app, 0);
  return files;
}

/** The source of a script the app loads from `output` (a path in the built app), given the source directory that
 * corresponds to the output's base directory: the same path with a source extension, else the one file of that name. */
function sourceOf(output: string, sourceBase: string, files: string[], exts: string[]): string | null {
  const stem = output.replace(/\.(m|c)?[jt]sx?$/, "");
  for (const ext of exts) { const p = resolve(sourceBase, stem + ext); if (existsSync(p)) return p; }
  for (const ext of exts) { const p = resolve(sourceBase, stem, "index" + ext); if (existsSync(p)) return p; }
  const name = basename(stem);
  const matches = files.filter((f) => exts.includes(extname(f)) && basename(f, extname(f)) === name);
  return matches.length === 1 ? matches[0]! : null;
}

/** The main process's source. */
function mainSource(app: string, pkg: { main?: string }, config: ElectronGenConfig): string {
  if (config.main) return resolve(app, config.main);
  if (pkg.main && /\.(m|c)?tsx?$/.test(pkg.main)) return resolve(app, pkg.main);
  for (const c of ["src/main.ts", "src/main/index.ts", "electron/main.ts", "main.ts"]) if (existsSync(join(app, c))) return join(app, c);
  if (pkg.main) {
    const rest = pkg.main.replace(/^\.\//, "").split("/").slice(1).join("/");
    // dist/main/index.cjs from src/main/index.ts, or .js: a bundler's output (electron-vite, a Vite config per layer)
    // of the same name under src.
    for (const ext of SOURCE_EXTS) { const p = join(app, "src", rest.replace(/\.(m|c)?js$/, ext)); if (rest && existsSync(p)) return p; }
  }
  throw new Error("project-gen --electron: no main process source found; name it with --main (or \"main\" in the config)");
}

/** A path expression's file: its string literals joined, and whether it is relative to the app's root. */
function pathOf(t: typeof ts, expr: ts.Expression): { path: string; fromRoot: boolean } | null {
  const parts: string[] = [];
  let fromRoot = false;
  const visit = (n: ts.Node) => {
    if (t.isStringLiteral(n) || t.isNoSubstitutionTemplateLiteral(n)) parts.push(n.text);
    else if (t.isPropertyAccessExpression(n) && n.name.text === "getAppPath") fromRoot = true;
    t.forEachChild(n, visit);
  };
  visit(expr);
  if (parts.length === 0) return null;
  return { path: posix.normalize(posix.join(...parts)).replace(/^\.\//, ""), fromRoot };
}

/** The layers named in the main process's source, with notes on what it could not follow. `pages` gets each page's
 * source file, by its path in the output. */
function detect(app: string, out: string, mainSrc: string, mainOutput: string, notes: string[], pages: Map<string, string>): ElectronLayer[] {
  const t = typescript();
  const text = readFileSync(mainSrc, "utf8");
  const sf = t.createSourceFile(mainSrc, text, t.ScriptTarget.Latest, true, mainSrc.endsWith("x") ? t.ScriptKind.TSX : t.ScriptKind.TS);
  const files = appFiles(app, out);
  const mainOutDir = posix.dirname(mainOutput);
  const layers: ElectronLayer[] = [{ kind: "main", source: toPosix(relative(app, mainSrc)), output: mainOutput }];
  const seen = new Set<string>([mainOutput]);
  const where = (n: ts.Node) => `${toPosix(relative(app, mainSrc))}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
  const outputOf = (expr: ts.Expression, what: string): string | null => {
    const p = pathOf(t, expr);
    if (!p) { notes.push(`${where(expr)}: the ${what} path is not built from string literals; name the layer in the config's "layers"`); return null; }
    return p.fromRoot ? p.path : posix.normalize(posix.join(mainOutDir, p.path));
  };
  const add = (kind: ElectronLayerKind, output: string, at: ts.Node, page?: string) => {
    if (seen.has(output)) return;
    seen.add(output);
    // The output's path relative to main's output directory is the source's relative to main's source directory.
    const fromMain = posix.relative(page ? posix.dirname(page) : mainOutDir, output);
    const base = page ? pageSourceDirs.get(page)! : dirname(mainSrc);
    const src = sourceOf(fromMain, base, files, SOURCE_EXTS);
    if (!src) { notes.push(`${where(at)}: no source found for the ${kind} script ${output}; name it in the config's "layers"`); return; }
    layers.push({ kind, source: toPosix(relative(app, src)), output, ...(page ? { page } : {}) });
  };
  /** The page a loadURL argument names in the output tree, or null for one served from elsewhere:
   * - a literal URL of the app's own scheme (protocol.handle): its path (`app://main/out/renderer/index.html` is
   *   out/renderer/index.html), as a handler serving the app's files has it;
   * - a file URL built from the main script's folder, `new URL("../renderer/index.html", "file://" + __dirname)` (URL
   *   resolution: the base's last segment is a file unless the base ends in "/") or `"file://" + path.join(__dirname,
   *   "../renderer/index.html")`, through `.toString()` or `.href`;
   * - of `dev ? "http://localhost:5173" : fileUrl` (a dev server in development), whichever branch is the app's own. */
  const urlPage = (expr: ts.Expression): string | null => {
    if (t.isParenthesizedExpression(expr)) return urlPage(expr.expression);
    if (t.isConditionalExpression(expr)) return urlPage(expr.whenTrue) ?? urlPage(expr.whenFalse);
    if (t.isCallExpression(expr) && t.isPropertyAccessExpression(expr.expression) && expr.expression.name.text === "toString" && expr.arguments.length === 0) return urlPage(expr.expression.expression);
    if (t.isPropertyAccessExpression(expr) && expr.name.text === "href") return urlPage(expr.expression);
    if (t.isStringLiteral(expr) || t.isNoSubstitutionTemplateLiteral(expr)) {
      const own = /^[a-z][a-z0-9+.-]*:\/\/[^/]+\/./i.test(expr.text) && !/^(https?|file|data|blob):/i.test(expr.text);
      return own ? decodeURIComponent(new URL(expr.text).pathname).replace(/^\/+/, "") : null;
    }
    const dirnameIn = (n: ts.Node): boolean => (t.isIdentifier(n) && n.text === "__dirname") || (t.forEachChild(n, (c) => dirnameIn(c) || undefined) ?? false);
    if (t.isNewExpression(expr) && t.isIdentifier(expr.expression) && expr.expression.text === "URL" && expr.arguments?.length === 2) {
      const [rel, base] = expr.arguments as unknown as [ts.Expression, ts.Expression];
      if (!(t.isStringLiteral(rel) || t.isNoSubstitutionTemplateLiteral(rel)) || !dirnameIn(base)) return null;
      const slash = t.isBinaryExpression(base) && (t.isStringLiteral(base.right) || t.isNoSubstitutionTemplateLiteral(base.right)) && base.right.text.endsWith("/");
      return posix.normalize(posix.join(slash ? mainOutDir : posix.dirname(mainOutDir), rel.text));
    }
    if (t.isBinaryExpression(expr) && expr.operatorToken.kind === t.SyntaxKind.PlusToken && (t.isStringLiteral(expr.left) || t.isNoSubstitutionTemplateLiteral(expr.left)) &&
        /^file:\/\/$/i.test(expr.left.text) && dirnameIn(expr.right)) {
      return outputOf(expr.right, "page");
    }
    return null;
  };
  const pageSourceDirs = new Map<string, string>();
  const loads: { page: string; at: ts.Node }[] = [];
  const visit = (n: ts.Node) => {
    if (t.isCallExpression(n) && t.isPropertyAccessExpression(n.expression) && n.arguments.length > 0) {
      const name = n.expression.name.text, recv = n.expression.expression;
      if (name === "fork" && t.isIdentifier(recv) && recv.text === "utilityProcess") { const o = outputOf(n.arguments[0]!, "utility process"); if (o) add("utility", o, n); }
      else if (name === "fork" && t.isIdentifier(recv) && /^(child_process|cp|childProcess)$/.test(recv.text))
        notes.push(`${where(n)}: child_process.fork runs Electron as Node; that script is not generated (use utilityProcess.fork)`);
      else if (name === "loadFile") { const o = outputOf(n.arguments[0]!, "page"); if (o) loads.push({ page: o, at: n }); }
      else if (name === "loadURL") {
        const page = urlPage(n.arguments[0]!);
        if (page !== null) loads.push({ page, at: n });
        else notes.push(`${where(n)}: loadURL pages are served from elsewhere; their scripts are not generated (a renderer the app serves itself can be named in the config's "layers", with its "url")`);
      }
    }
    if (t.isNewExpression(n) && t.isIdentifier(n.expression) && n.expression.text === "Worker" && n.arguments?.length) {
      const o = outputOf(n.arguments[0]!, "worker thread"); if (o) add("worker", o, n);
    }
    if (t.isPropertyAssignment(n) && (t.isIdentifier(n.name) || t.isStringLiteral(n.name)) && n.name.text === "preload") {
      const o = outputOf(n.initializer, "preload"); if (o) add("preload", o, n);
    }
    t.forEachChild(n, visit);
  };
  visit(sf);
  for (const { page, at } of loads) {
    const fromMain = posix.relative(mainOutDir, page);
    let src = resolve(dirname(mainSrc), fromMain);
    if (!existsSync(src)) {
      const matches = files.filter((f) => basename(f) === basename(page));
      if (matches.length !== 1) { notes.push(`${where(at)}: no source found for the page ${page}; name its scripts in the config's "layers"`); continue; }
      src = matches[0]!;
    }
    pageSourceDirs.set(page, dirname(src));
    for (const s of pageScripts(readFileSync(src, "utf8"))) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(s.src)) continue;
      add("renderer", scriptOutput(page, s.src), at, page);
    }
    pages.set(page, src);
  }
  return layers;
}

/** Where a page's script lands in the output: beside the page as it names it, with .js for a TypeScript or JSX source (a Vite
 * page names its entry's source, ./main.ts or /src/main.jsx). */
export function scriptOutput(page: string, src: string): string {
  return posix.normalize(posix.join(posix.dirname(page), src.replace(/^\.\//, "").replace(/\.(?:(m|c)?tsx?|jsx)$/, ".js")));
}

/** A page's <script src> entries. */
export function pageScripts(html: string): { tag: string; src: string; module: boolean }[] {
  const out: { tag: string; src: string; module: boolean }[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>\s*<\/script>/gi)) {
    const attrs = m[1]!, src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    if (src) out.push({ tag: m[0], src, module: /\btype\s*=\s*["']module["']/i.test(attrs) });
  }
  return out;
}

/** The names a wasm module's custom section `name` holds, read without compiling it. */
function customSections(bytes: Uint8Array, name: string): Uint8Array[] {
  const found: Uint8Array[] = [];
  let i = 8;
  const leb = () => { let v = 0, shift = 0, b; do { b = bytes[i++]!; v |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80); return v >>> 0; };
  while (i < bytes.length) {
    const id = bytes[i++]!, size = leb(), end = i + size;
    if (id === 0) {
      const len = leb(), n = new TextDecoder().decode(bytes.subarray(i, i + len));
      if (n === name) found.push(bytes.subarray(i + len, end));
    }
    i = end;
  }
  return found;
}

/** The modules a layer's module imports from its host (the host-modules section), less Node builtins and electron. */
function javascriptModules(bytes: Uint8Array): string[] {
  const mods = new Set<string>();
  for (const s of customSections(bytes, "scriptc.host-modules")) {
    try { for (const m of (JSON.parse(new TextDecoder().decode(s)).modules ?? []) as { module?: string }[]) if (m.module) mods.add(m.module); } catch { /* not ours */ }
  }
  const builtin = (m: string) => m.startsWith("node:") || builtinModules.includes(m);
  return [...mods].filter((m) => m !== "electron" && !m.startsWith("electron/") && !builtin(m)).sort();
}

/** The host runtime bundles (scripts/electron-host.mjs), built on demand in a checkout. */
function runtimeFiles(): { esm: string; cjs: string; script: string } {
  const dir = fileURLToPath(new URL("./", import.meta.url));
  const esm = join(dir, "scriptw-host.mjs"), cjs = join(dir, "scriptw-host.cjs"), script = join(dir, "scriptw-host.js");
  if (![esm, cjs, script].every((f) => existsSync(f)))
    throw new Error(`project-gen --electron: the host runtime bundles are missing (${dir}); run \`node packages/compiler/scripts/electron-host.mjs\` after tsc`);
  return { esm, cjs, script };
}

const relImport = (fromFile: string, toFile: string) => { const r = posix.relative(posix.dirname(fromFile), toFile); return r.startsWith(".") ? r : `./${r}`; };
const HEADER = "// Generated by scriptw project-gen --electron. It names no app code: the app is the compiled module it loads.\n";
const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const inlineBytes = (bytes: Uint8Array) => { const b = JSON.stringify(base64(bytes)); return `(Uint8Array.fromBase64 ? Uint8Array.fromBase64(${b}) : Uint8Array.from(atob(${b}), (c) => c.charCodeAt(0)))`; };
const REQUIRE_MODULES = "new Proxy({}, { get: (_, spec) => typeof spec === \"string\" ? require(spec) : undefined })";

/** Adds 'wasm-unsafe-eval' to a page's Content-Security-Policy script-src (or default-src) when it lacks it. */
function allowWasm(html: string, page: string, notes: string[]): string {
  return html.replace(/(<meta\b[^>]*http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*content\s*=\s*")([^"]*)(")/i, (all, pre: string, csp: string, post: string) => {
    const directives = csp.split(";").map((d) => d.trim()).filter(Boolean);
    const at = directives.findIndex((d) => d.startsWith("script-src ")), fallback = directives.findIndex((d) => d.startsWith("default-src "));
    const i = at >= 0 ? at : fallback;
    if (i < 0 || /'wasm-unsafe-eval'|'unsafe-eval'/.test(directives[i]!)) return all;
    directives[i] += " 'wasm-unsafe-eval'";
    notes.push(`${page}: added 'wasm-unsafe-eval' to its Content-Security-Policy ${at >= 0 ? "script-src" : "default-src"}`);
    return pre + directives.join("; ") + post;
  });
}

/** An Electron app's layers as project-gen --electron finds them (the config's "layers", else the main process's
 * source), and each page's source file by its path in the output. */
export interface ElectronAppPlan {
  app: string;
  pkg: Record<string, unknown> & { main?: string; name?: string; productName?: string; version?: string };
  out: string;
  electron: number;
  layers: ElectronLayer[];
  pageSourceFiles: Map<string, string>;
  notes: string[];
}

/** Finds an app's layers and pages; `defaultOut` is the output directory under the app when the config names none. */
export function planElectronApp(config: ElectronGenConfig, defaultOut: string): ElectronAppPlan {
  const app = resolve(config.app);
  const pkgPath = join(app, "package.json");
  if (!existsSync(pkgPath)) throw new Error(`project-gen --electron: ${app} has no package.json`);
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as ElectronAppPlan["pkg"];
  const out = resolve(config.out ?? join(app, defaultOut));
  const electron = config.electron ?? electronMajor(app);
  if (electron === undefined) throw new Error("project-gen --electron: the app's electron package is not installed; give the major with --electron-version");
  const notes: string[] = [];
  const pageSourceFiles = new Map<string, string>();

  let layers: ElectronLayer[];
  if (config.layers) {
    layers = config.layers.map((l) => ({ ...l, output: toPosix(l.output), source: toPosix(l.source) }));
    if (!layers.some((l) => l.kind === "main")) throw new Error("project-gen --electron: the config's layers name no main layer");
    for (const l of layers) if (l.page && !pageSourceFiles.has(l.page)) {
      const files = appFiles(app, out);
      const src = files.find((f) => toPosix(relative(app, f)).endsWith(l.page!)) ?? files.find((f) => basename(f) === basename(l.page!));
      if (src) pageSourceFiles.set(l.page, src); else notes.push(`no source found for the page ${l.page}`);
    }
  } else {
    const src = mainSource(app, pkg, config);
    const mainOutput = pkg.main && /\.(m|c)?js$/.test(pkg.main) ? posix.normalize(pkg.main.replace(/^\.\//, "")) : "main.js";
    layers = detect(app, out, src, mainOutput, notes, pageSourceFiles);
  }
  return { app, pkg, out, electron, layers, pageSourceFiles, notes };
}

/** Runs project-gen --electron. `compileLayer` builds one layer's module at the path it is given. */
export async function electronGen(config: ElectronGenConfig, compileLayer: CompileLayer, opts: { log?: (line: string) => void } = {}): Promise<ElectronGenResult> {
  const log = opts.log ?? (() => {});
  const { app, pkg, out, electron, layers, pageSourceFiles, notes } = planElectronApp(config, join(".scriptw", "electron"));
  for (const l of layers) log(`project-gen --electron: ${l.kind} ${l.source} -> ${l.output}`);

  // A previous run's output is replaced; any other non-empty directory is refused.
  if (existsSync(out) && readdirSync(out).length > 0) {
    if (!existsSync(join(out, ELECTRON_REPORT))) throw new Error(`project-gen --electron: ${out} is not empty and was not written by project-gen --electron`);
    rmSync(out, { recursive: true, force: true });
  }
  mkdirSync(out, { recursive: true });
  const runtime = runtimeFiles();
  const written: string[] = [];
  const write = (rel: string, data: string | Uint8Array) => { const p = join(out, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); written.push(p); };
  const hostModules = ["electron", ...(config.hostModules ?? [])];
  const tmp = mkdtempSync(join(tmpdir(), "scriptw-electron-"));
  const results: ElectronLayerResult[] = [];
  const pageScriptsOut = new Map<string, ElectronLayerResult[]>();
  let usesEsm = false, usesCjs = false, usesScript = false;
  const asked = config.compile?.["npmStatic"] as readonly string[] | "auto" | undefined;
  // A sandboxed preload, Electron's default, can require no package. One with the sandbox off keeps Node's require.
  const sandboxed = !/\bsandbox\s*:\s*false\b/.test(readFileSync(resolve(app, layers.find((l) => l.kind === "main")!.source), "utf8"));
  try {
    for (const [k, l] of layers.entries()) {
      const t0 = Date.now();
      const node = l.kind !== "renderer";
      const wasmPath = join(tmp, `layer${k}.wasm`);
      // Nothing in a page or a sandboxed preload could answer `import "pkg"`: their packages are compiled in.
      const packages = l.kind === "renderer" || l.kind === "preload" && sandboxed
        ? pagePackages(resolve(app, l.source)).filter((name) => !(node && hostModules.includes(name))) : [];
      if (packages.length) log(`project-gen --electron: ${l.kind} ${l.output}: compiles in ${packages.join(", ")}`);
      const r = await compileLayer(resolve(app, l.source), wasmPath, {
        outputKind: "wasmgc", release: true, browser: true, dynModel: "native", targets: `electron>=${electron}`,
        ...(config.partial === false ? {} : { partial: true }),
        ...(node ? { nodeHost: true, hostModules } : {}),
        // A main process, utility process or worker thread runs in Node: no window, no document (a preload has both).
        ...(node && l.kind !== "preload" ? { nodeWorld: true } : {}),
        ...(packages.length ? { experimentalTsNativeAny: true } : {}),
        ...config.compile,
        ...(packages.length && asked !== "auto" ? { npmStatic: [...new Set([...packages, ...asked ?? []])] } : {}),
      });
      if (!r.ok) throw new Error(`project-gen --electron: the ${l.kind} (${l.source}) did not compile${r.message ? `: ${r.message}` : ""}`);
      const bytes = new Uint8Array(readFileSync(wasmPath));
      const fences = r.fences ?? [];
      for (const f of fences) log(`project-gen --electron: ${l.kind}: fenced ${f.kind} ${f.name} (${f.module ?? relative(app, f.file)}:${f.line}): ${f.code}`);
      const javascript = javascriptModules(bytes);
      // The loader's form follows how Electron loads the file. A preload is a classic script unless it is .mjs (Electron
      // ignores "type" for preloads), and a sandboxed one can load no other file: module and runtime are inlined. A
      // page script cannot fetch its .wasm from file://: the module is inlined and the page loads the runtime first.
      // Other Node realms load an ES module loader (the generated package.json says "type": "module"), or a CommonJS
      // one for .cjs, beside their .wasm. The main process stays an ES module where it can: Electron waits for its
      // top-level await before emitting ready, so the app's pre-ready calls (protocol.registerSchemesAsPrivileged,
      // app.setPath) still come first.
      const label = `${{ main: "main process", utility: "utility process", worker: "worker thread", preload: "preload", renderer: "renderer" }[l.kind]} ${l.output}`;
      const ext = posix.extname(l.output);
      let loader: string, inlined = 0;
      if (l.kind === "renderer" || (l.kind === "preload" && ext !== ".mjs")) {
        usesScript = true;
        const payload = inlineBytes(bytes);
        inlined = payload.length;
        if (l.kind === "renderer") {
          if (javascript.length) notes.push(`${l.output}: the page script imports ${javascript.join(", ")} as page JavaScript, which the generated page does not load; compile them in (--compile-packages)`);
          loader = `${HEADER}scriptwHost.startLayer(${JSON.stringify(label)}, ${payload}, { values: "copy" });\n`;
        } else {
          // A sandboxed preload's `process` and `require` are its wrapper's parameters, not globals.
          const runtimeText = readFileSync(runtime.script, "utf8");
          inlined += runtimeText.length;
          loader = `"use strict";\n${HEADER}${runtimeText}\nscriptwHost.startLayer(${JSON.stringify(label)}, ${payload}, { modules: ${REQUIRE_MODULES}, globals: { process, require }, values: "copy" });\n`;
        }
      } else {
        const wasm = l.output.replace(/\.(m|c)?js$/, "") + ".wasm";
        write(wasm, bytes);
        const wasmName = JSON.stringify(`./${posix.basename(wasm)}`);
        if (ext === ".cjs") {
          usesCjs = true;
          if (l.kind === "main") notes.push(`${l.output}: a CommonJS main process starts the compiled main after ready may have fired; name it .js or .mjs to keep its pre-ready calls before ready`);
          loader = `"use strict";\n${HEADER}const { readFileSync } = require("node:fs");\nconst { pathToFileURL } = require("node:url");\n` +
            `const { startLayer } = require(${JSON.stringify(relImport(l.output, "scriptw-host.cjs"))});\n` +
            `startLayer(${JSON.stringify(label)}, readFileSync(require("node:path").join(__dirname, ${wasmName})), { modules: ${REQUIRE_MODULES}, url: pathToFileURL(__filename).href, filename: __filename, dirname: __dirname, values: "copy" });\n`;
        } else {
          usesEsm = true;
          loader = `${HEADER}import { readFileSync } from "node:fs";\nimport { createRequire } from "node:module";\n` +
            `import { startLayer } from ${JSON.stringify(relImport(l.output, "scriptw-host.mjs"))};\n` +
            `const require = createRequire(import.meta.url);\n` +
            `await startLayer(${JSON.stringify(label)}, readFileSync(new URL(${wasmName}, import.meta.url)), { modules: ${REQUIRE_MODULES}, url: import.meta.url, filename: import.meta.filename, dirname: import.meta.dirname, values: "copy"${l.kind === "preload" ? ", globals: { process, require }" : ""} });\n`;
        }
      }
      write(l.output, loader);
      const res: ElectronLayerResult = { ...l, wasmBytes: bytes.length, loaderBytes: Buffer.byteLength(loader) - inlined, fences, javascript, ms: Date.now() - t0 };
      results.push(res);
      if (l.page) { const list = pageScriptsOut.get(l.page) ?? []; list.push(res); pageScriptsOut.set(l.page, list); }
      log(`project-gen --electron: ${l.kind} ${l.output}: ${bytes.length} B wasm, ${fences.length} fences${javascript.length ? `, JavaScript imports ${javascript.join(", ")}` : ""} (${res.ms} ms)`);
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  // Pages: the host runtime before the first compiled script; a module script becomes a deferred classic one.
  for (const [page, src] of pageSourceFiles) {
    let html = readFileSync(src, "utf8");
    const ours = new Set((pageScriptsOut.get(page) ?? []).map((l) => l.output));
    let hostAdded = false;
    for (const s of pageScripts(html)) {
      const output = scriptOutput(page, s.src);
      if (!ours.has(output)) continue;
      const tag = `<script src="${relImport(page, output)}"${s.module ? " defer" : ""}></script>`;
      const host = hostAdded ? "" : `<script src="${relImport(page, "scriptw-host.js")}"${s.module ? " defer" : ""}></script>\n`;
      hostAdded = true;
      html = html.replace(s.tag, host + tag);
    }
    html = allowWasm(html, page, notes);
    write(page, html);
    // The page's other local files (styles, images) as the page names them.
    for (const m of html.matchAll(/\b(?:href|src)\s*=\s*["']([^"'#?]+)["']/gi)) {
      const ref = m[1]!;
      if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith("/")) continue;
      const target = posix.normalize(posix.join(posix.dirname(page), ref));
      if (ours.has(target) || target === "scriptw-host.js" || existsSync(join(out, target))) continue;
      const from = resolve(dirname(src), ref);
      if (existsSync(from) && statSync(from).isFile()) { mkdirSync(dirname(join(out, target)), { recursive: true }); copyFileSync(from, join(out, target)); written.push(join(out, target)); }
    }
  }
  const runtimeOut: { file: string; bytes: number }[] = [];
  if (usesEsm) { write("scriptw-host.mjs", readFileSync(runtime.esm)); runtimeOut.push({ file: "scriptw-host.mjs", bytes: statSync(runtime.esm).size }); }
  if (usesCjs) { write("scriptw-host.cjs", readFileSync(runtime.cjs)); runtimeOut.push({ file: "scriptw-host.cjs", bytes: statSync(runtime.cjs).size }); }
  if (usesScript && pageSourceFiles.size) { write("scriptw-host.js", readFileSync(runtime.script)); runtimeOut.push({ file: "scriptw-host.js", bytes: statSync(runtime.script).size }); }
  if (results.some((l) => l.kind === "preload" && posix.extname(l.output) !== ".mjs")) runtimeOut.push({ file: "(inlined in each preload)", bytes: statSync(runtime.script).size });

  // The app's package.json, pointing at the generated main; its build tooling stays behind.
  const main = results.find((l) => l.kind === "main")!;
  const kept = Object.fromEntries(Object.entries(pkg).filter(([k]) => k !== "scripts" && k !== "devDependencies"));
  write("package.json", JSON.stringify({ ...kept, main: main.output, type: "module" }, null, 2) + "\n");
  const report = {
    schema: REPORT_SCHEMA, electron,
    layers: results.map((l) => ({ kind: l.kind, source: l.source, output: l.output, ...(l.page ? { page: l.page } : {}), wasmBytes: l.wasmBytes, loaderBytes: l.loaderBytes, javascript: l.javascript, fences: l.fences.map((f) => ({ kind: f.kind, name: f.name, file: toPosix(relative(app, f.file)), line: f.line, code: f.code })) })),
    javascript: { loaders: results.reduce((n, l) => n + l.loaderBytes, 0), runtime: runtimeOut, packages: [...new Set(results.flatMap((l) => l.javascript))].sort() },
    notes,
  };
  write(ELECTRON_REPORT, JSON.stringify(report, null, 2) + "\n");
  for (const n of notes) log(`project-gen --electron: note: ${n}`);
  const wasm = results.reduce((n, l) => n + l.wasmBytes, 0);
  log(`project-gen --electron: ${results.length} layers compiled (${wasm} B wasm, ${results.reduce((n, l) => n + l.fences.length, 0)} fences); JavaScript left: loaders ${report.javascript.loaders} B, host runtime ${runtimeOut.filter((r) => !r.file.startsWith("(")).map((r) => `${r.file} ${r.bytes} B`).join(", ")}${results.some((l) => l.kind === "preload") ? " (and inlined in each preload)" : ""}${report.javascript.packages.length ? `, packages ${report.javascript.packages.join(", ")}` : ""}; wrote ${relative(process.cwd(), out) || "."}`);
  return { out, electron, layers: results, runtime: runtimeOut, notes, written };
}
