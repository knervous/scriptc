/* scriptw project-gen (docs/profile-pipeline.md): types from running the program, as a step of its own.
 *
 * 1. A record build of the entry (ir/profile-record.ts) into a temporary directory, with its site table.
 * 2. A generated page (the elements the program looks up by id, or the config's page) whose loader instantiates the
 *    record build with the compiler's browser host; a temporary local server serves it.
 * 3. Coverage-guided exploration inside the page until saturation (profile/explore-page.ts), in the installed Chrome.
 * 4. The observations decided per site and written to the target directory:
 *      <out>/profile.json            the program's own sites (and dependencies' when deps is "inline")
 *      <out>/deps/<package>.json     one per dependency when deps is "separate"
 *      <out>/report.json             what the run saw: counts, coverage, the actions that gained, unreached functions
 *      <out>/refusals.json           what the compiler refuses in the program as written, by shape (profile/refusals.ts);
 *                                    written even when the record build fails; a run asked for a report then puts this
 *                                    list in <out>/report.html and stops there
 *      <out>/project-gen.json        the manifest: config and input hashes, and each output's hash
 *
 * Idempotent: a run whose config and input files hash as the manifest records does nothing. Outputs hold decisions
 * (a site's type, or the kinds it saw when it saw more than one), not raw counts, in a fixed order, and a file whose
 * content is unchanged is not rewritten. The counts, which vary with timing, are the report's alone.
 *
 * Dependencies are told by path: a file under node_modules/<package>/, or, in a bundle, the module esbuild marks with a
 * `// node_modules/<package>/...` comment before its code.
 *
 * A linked app (`linked`, profile/linked.ts): several pieces, each compiled from its own entry with its link options. Each
 * piece has its record build; the page starts them together (profile/linked-page.ts), and their site tables are one
 * table, a module compiled into two pieces naming its places once. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { FunctionDecision } from "./functions.js";
import { explorePage, type ExploreResult } from "./explore-page.js";
import { CLASS_SLOT, SITE_SLOTS, VALUE_KINDS, type ProfileSiteInfo } from "../ir/profile-record.js";
import type { PartialFence } from "../partial/partial.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import { getCatchSetting, getSourceRewrite, setCatchSetting, setSourceRewrite, sourceRewriteIdentity, withSyntaxRewritten } from "../frontend/program.js";
import { unusedClasses, type RanFunction } from "./unused-classes.js";
import { packageOfPath, packageResolver } from "./packages.js";
import type { ObservedParam } from "../migrate/profile-rules.js";
import { refusalReport, type RefusalReport } from "./refusals.js";
import { commonRoot, mergeSites, pieceCompileOptions, type LinkedConfig } from "./linked.js";
import { inScope } from "./scope.js";

export const PROFILE_SCHEMA = "scriptw-profile/2";
const MANIFEST_SCHEMA = "scriptw-project-gen/1";

export interface ProjectGenConfig {
  /** The program's entry (TypeScript, JavaScript, or a bundle). `scriptw project-gen` also takes a package here. */
  entry: string;
  /** Set for a package: the entry is its generated program (package-program.ts), and `root` the project it is in. */
  package?: string;
  root?: string;
  /** The target directory (default .scriptw/gen beside the entry). */
  out?: string;
  /** node_modules code: its own profile per package ("separate", the default), in profile.json ("inline"), or none. */
  deps?: "separate" | "inline" | "exclude";
  /** The scope (profile/scope.ts): only sites in files whose project-relative path starts with one of these (default:
   * every file), and only those files edited or copied by the migration assistant. */
  include?: string[];
  /** No sites in files whose project-relative path starts with one of these, and no edits. */
  exclude?: string[];
  /** An HTML page to load the program in (its markup; the loader is appended). */
  page?: string;
  explore?: { budgetMs?: number; seed?: number; idle?: number; repeats?: number; headed?: boolean };
  /** The browser (profile/browser.ts): "auto" (default: SCRIPTW_CHROME, then an installed one of version 137 or later,
   * then `scriptw install-browser`'s), "pinned" (only the installed Chrome for Testing: the same browser on every
   * machine), or a binary's path. */
  browser?: "auto" | "pinned" | (string & {});
  /** Compile options for the record build (browser, dynModel, conditions, npmStatic, ...). */
  compile?: Record<string, unknown>;
  /** The share of a site's observations one kind must have to be its type (default 0.99). */
  monomorphic?: number;
  /** The record build as a partial build (default true): code the compiler refuses is fenced (it throws if reached) and
   * the rest is still recorded and explored. False fails the run on the first refusal. */
  partial?: boolean;
  /** Published types for the packages compiled in (profile/published-types.ts): "npm" (the default) also asks npm for an
   * @types package that is not installed, and keeps it in the build cache; "installed" stays on this machine; "off". */
  types?: "npm" | "installed" | "off";
  /** The migration assistant (profile/assistant.ts): typed edits at this level, measured. Also run by `report` and
   * `apply`, at "exact" unless this says otherwise. */
  migrate?: "exact" | "assume";
  /** The report page <out>/report.html: true writes it and opens it in the default browser, "write" only writes it. */
  report?: boolean | "write";
  /** What to do with the kept edits: "none" (the default); "overlay", typed copies in <out>/src/ that a build given
   * this directory reads in place of unchanged sources (fences included); "write", the edits written into the sources
   * (never the fences), refusing files with uncommitted changes. */
  apply?: "none" | "overlay" | "write";
  /** apply "write": also write files with uncommitted changes or outside version control. */
  allowDirty?: boolean;
  /** A page app that ships as several linked WasmGC pieces (profile/linked.ts), with its paths absolute
   * (resolveLinked). `entry` then names the run (the first piece's, by default), and `root` defaults to the directory
   * the pieces' entries share. */
  linked?: LinkedConfig;
}

/** A class an object at a site was made by: a constructor function (an ES5 class) or a class, where it is declared. */
export interface SiteClass { kind: "function" | "class"; name: string; file: string; start: number }
/** One site's decision. `type`: the kind it always (by `monomorphic`) saw; else `kinds`, what it saw, sorted. A parameter
 * the run saw left out keeps "undefined" in its kinds however rarely. `classes`: when every object the site saw was made
 * by one class, or by one of two, those classes (the most seen first). */
export interface DecidedSite extends Omit<ProfileSiteInfo, "file" | "fn"> { file: string; fn: string; type?: string; kinds?: string[]; classes?: SiteClass[] }
/** `functions`: what a counted native run showed (profile/functions.ts). `root`: the directory, from this file's, their files are
 * named from; a profile without them has ".". */
export interface Profile { schema: typeof PROFILE_SCHEMA; root: string; scope: string; sites: DecidedSite[]; unreached: string[]; functions?: FunctionDecision[] }

export interface ProjectGenResult { upToDate: boolean; out: string; written: string[]; report?: Report }
/** JavaScript the compiler refused and compiled as a runtime error (a build's fences file), grouped; and the ones this run
 * reached, with how often each threw. */
interface ThrowingCode extends RefusalReport { reached: { error: string; times: number }[] }
/** A linked run's pieces as the page started them (an error: their main or frame threw), and the function imports nothing
 * supplied, which answered 0, with how often each was called. */
interface LinkedRun { pieces: { name: string; sites: number; error?: string }[]; stubbed: Record<string, number> }
interface Report { throws?: ThrowingCode; exploration: Omit<ExploreResult, "dump" | "errors" | "steps" | "extra"> & { sites: number; functions: number; reached: number }; steps: ExploreResult["steps"]; errors: string[]; fences: PartialFence[]; linked?: LinkedRun; ms: { record: number; explore: number; total: number } }

const sha = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");
const stable = (v: unknown) => JSON.stringify(v, null, 1) + "\n";
/** The compiler's dist root (this file is dist/profile/project-gen.js). */
const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const NULLISH_SITES = new Set(["param", "local", "return", "field", "property", "element", "lookup"]);
/** A site's decision from its counts: the kind it saw in at least `threshold` of its values (`type`), else the kinds it
 * saw (`kinds`, sorted). A parameter, local, result, field or lookup that saw `undefined` or `null` keeps them however rarely: a lookup
 * that found nothing once in a thousand calls still answers null, and a type written from the site (a migration's
 * TypeScript copy) has to allow it, or the typed code throws where the null arrives. Its other kind still decides, with
 * the nullish kinds beside it. */
export function decideKinds(site: string, counts: ReadonlyMap<string, number>, total: number, threshold: number): { type: string } | { kinds: string[] } {
  const seen = [...counts].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  // A `!` at a lookup is written only where none missed.
  const nullish = NULLISH_SITES.has(site) ? ["null", "undefined"].filter((n) => (counts.get(n) ?? 0) > 0) : [];
  const rest = seen.filter(([n]) => !nullish.includes(n)), held = total - nullish.reduce((a, n) => a + (counts.get(n) ?? 0), 0);
  if (nullish.length > 0 && rest.length > 0) return rest[0]![1] >= threshold * held ? { kinds: [rest[0]![0], ...nullish].sort() } : { kinds: seen.map(([n]) => n).sort() };
  return seen[0]![1] >= threshold * total ? { type: seen[0]![0] } : { kinds: seen.map(([n]) => n).sort() };
}

/** A recorded site's decision from a run's counters (its kinds, its classes), or null when the run did not reach it.
 * `rel` names a file from the project root. */
export function decideRecordedSite(s: ProfileSiteInfo, k: number, dump: { data: number[]; cls?: number[]; keys?: string[] }, threshold: number, rel: (file: string) => string): DecidedSite | null {
  const base = k * SITE_SLOTS, total = dump.data[base] ?? 0, file = rel(s.file);
  if (!total) return null;
  // int32 is a number: a site that saw both is a number (a timestamp is whole or not by chance), so the decision
  // does not flip between runs on how many fractions it happened to see.
  const counts = new Map(VALUE_KINDS.map((name, j) => [name as string, dump.data[base + 1 + j] ?? 0]));
  if (counts.get("number")! > 0 && counts.get("int32")! > 0) { counts.set("number", counts.get("number")! + counts.get("int32")!); counts.set("int32", 0); }
  // Lists: an empty one fits a list of numbers or a list of such lists. One site that saw both, or other lists, saw
  // lists. One that saw only empty ones stays "emptyList": a local filled by push after it starts empty is seen so,
  // and takes its type from where it goes (profile/ts-copy.ts).
  const empty = counts.get("emptyList")!, numbers = counts.get("numbers")!, lists = counts.get("numberLists")!, other = counts.get("array")!;
  if (empty + numbers + lists > 0) {
    const into = other > 0 || (numbers > 0 && lists > 0) ? "array" : numbers > 0 ? "numbers" : lists > 0 ? "numberLists" : "emptyList";
    for (const k of ["emptyList", "numbers", "numberLists"]) counts.set(k, 0);
    counts.set(into, (into === "array" ? other : 0) + empty + numbers + lists);
  }
  const { file: _f, fn: _fn, ...info } = s;
  // The classes of its objects: one, or two, when no object was of another (or of none the program declares).
  const objects = (counts.get("object") ?? 0) + (counts.get("instance") ?? 0);
  const inA = dump.data[base + CLASS_SLOT] ?? 0, inB = dump.data[base + CLASS_SLOT + 1] ?? 0, outside = dump.data[base + CLASS_SLOT + 2] ?? 0;
  const classOf = (slot: number): SiteClass | null => {
    const c = dump.cls?.[k * 2 + slot] ?? 0, key = c > 0 ? dump.keys?.[c - 1] : undefined;
    if (!key) return null;
    const parsed = JSON.parse(key) as SiteClass;
    return parsed.file ? { ...parsed, file: rel(parsed.file) } : null;
  };
  const classes = objects > 0 && outside === 0 && inA + inB === objects ? [classOf(0), ...(inB > 0 ? [classOf(1)] : [])] : [];
  const ordered = inB > inA ? classes.reverse() : classes;
  const decided: DecidedSite = { ...info, file, fn: s.name ?? s.fn, ...decideKinds(s.kind, counts, total, threshold), ...(ordered.length && ordered.every((c) => c !== null) ? { classes: ordered as SiteClass[] } : {}) };
  return decided;
}

/** Writes `text` at `path` unless the file already holds it; answers whether it wrote. */
const slashed = (path: string): string => path.split(sep).join("/");
function put(path: string, text: string): boolean {
  if (existsSync(path) && readFileSync(path, "utf8") === text) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return true;
}

/** What a counted native run put into an earlier profile, which this run keeps. */
function countedFunctions(path: string): Pick<Partial<Profile>, "root" | "functions"> {
  if (!existsSync(path)) return {};
  const { root, functions } = JSON.parse(readFileSync(path, "utf8")) as Profile;
  return functions === undefined ? {} : { root, functions };
}

/** The loader of a single module's record build. */
function moduleLoader(): string {
  return `<script type="module">
import { instantiateWasmGc } from "/scriptw/backend/wasmgc/host.js";
const bytes = new Uint8Array(await (await fetch("/app.wasm")).arrayBuffer());
const mod = await instantiateWasmGc(bytes, { error: (...x) => console.error(...x) });
const ex = mod.instance.exports;
globalThis.__scriptwProfile = {
  coverage: () => (ex.__prof_cov ? ex.__prof_cov() : 0),
  dump: () => { if (!ex.__prof_n) return { sites: 0, data: [] }; const n = ex.__prof_n(), data = new Array(n * ${SITE_SLOTS}); for (let i = 0; i < data.length; i++) data[i] = ex.__prof_get(i);
    const cls = ex.__prof_cls ? Array.from({ length: n * 2 }, (_, i) => ex.__prof_cls(i)) : [], keys = ex.__prof_cls_n ? Array.from({ length: ex.__prof_cls_n() }, (_, c) => String(ex.__prof_cls_key(c + 1))) : [];
    return { sites: n, data, cls, keys }; },
};
globalThis.__scriptwProfile.text = (e) => String(e instanceof WebAssembly.Exception && ex.exnText ? ex.exnText(e.getArg(ex.exn, 0)) : e && e.message !== undefined ? e.message : e);
try { await mod.main(); } catch (e) { console.error("main threw: " + (e instanceof WebAssembly.Exception ? globalThis.__scriptwProfile.text(e) : e)); throw e; }
</script>`;
}

/** The loader of a linked app's record builds (profile/linked-page.ts): the pieces, served as /pieces/<name>.wasm, and
 * the core as /core.wasm. */
function linkedLoader(linked: LinkedConfig, pieces: { name: string; sites: number; frame?: string }[]): string {
  const options = { ffiModule: linked.ffiModule, memory: linked.memory, allocator: linked.allocator, siteSlots: SITE_SLOTS, animate: true };
  return `<script type="module">
import { startLinked } from "/scriptw/profile/linked-page.js";
const bytes = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());
const pieces = await Promise.all(${JSON.stringify(pieces)}.map(async (p) => ({ ...p, bytes: await bytes("/pieces/" + p.name + ".wasm") })));
const page = await startLinked({ ...${JSON.stringify(options)}, pieces,${linked.core ? ` core: { bytes: await bytes("/core.wasm")${linked.core.init ? `, init: ${JSON.stringify(linked.core.init)}` : ""} },` : ""}
  hostOptions: { error: (...x) => console.error(...x) }, log: (line) => console.error(line) });
globalThis.__scriptwProfile = { coverage: page.coverage, dump: page.dump, text: page.text,
  extra: () => ({ pieces: page.pieces.map((p) => ({ name: p.name, ...(p.error === undefined ? {} : { error: p.error }) })), stubbed: page.stubbed }) };
await page.run();
</script>`;
}

function pageHtml(sources: Iterable<string>, page: string | undefined, loader: string): string {
  if (page) { const html = readFileSync(page, "utf8"); return html.includes("</body>") ? html.replace("</body>", `${loader}\n</body>`) : html + loader; }
  // The elements the program looks up: an id lookup, or any string that is a bare id selector (`mount("#app")`). Each
  // has a size, so one the program only listens on (a button it never fills) can still be clicked.
  const ids = new Set<string>();
  for (const text of sources) for (const m of text.matchAll(/(?:getElementById\(\s*["'`]([\w-]+)["'`]|["'`]#([A-Za-z][\w-]*)["'`])/g)) ids.add(m[1] ?? m[2]!);
  return `<!doctype html><html><head><meta charset="utf-8"><title>scriptw project-gen</title></head><body>
${[...ids].sort().map((id) => `<div id="${id}" style="min-width:24px;min-height:24px"></div>`).join("\n")}
${loader}
</body></html>`;
}

const TYPES: Record<string, string> = { ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".html": "text/html; charset=utf-8", ".json": "application/json" };
/** Serves the page, the compiler's dist under /scriptw/, and `files` (a served path to the file it is). */
async function serve(files: ReadonlyMap<string, string>, html: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    const headers = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cache-Control": "no-store" };
    if (path === "/") { res.writeHead(200, { ...headers, "Content-Type": TYPES[".html"]! }).end(html); return; }
    const file = path.startsWith("/scriptw/") ? join(DIST, path.slice("/scriptw/".length)) : files.get(path) ?? null;
    if (!file || (path.startsWith("/scriptw/") && !resolve(file).startsWith(DIST)) || !existsSync(file)) { res.writeHead(404, headers).end(); return; }
    res.writeHead(200, { ...headers, "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/`, close: () => new Promise((ok) => server.close(() => ok())) };
}

/** node:test in a record build (a test file as the entry, so a module's own tests drive its run): test() and it() queue
 * each test, which runs in order once the modules have loaded, its failure printed; describe() runs its body at once.
 * Options that skip a test skip it. Subtests run in place. No hooks, no mocks. */
export const NODE_TEST_RUNNER = `// node:test for a scriptw project-gen record build (profile/project-gen.ts)
const queue = []
let started = false
async function runOne(name, body) {
  try {
    await body({ name, test: (inner, options, fn) => runOne(String(inner), typeof options === 'function' ? options : fn), diagnostic() {} })
    console.log('ok - ' + name)
  } catch (error) {
    console.error('not ok - ' + name + ': ' + (error && error.message !== undefined ? error.message : String(error)))
  }
}
async function runAll() {
  for (let i = 0; i < queue.length; i++) await runOne(queue[i].name, queue[i].body)
}
export default function test(name, options, fn) {
  const body = typeof options === 'function' ? options : fn
  if (typeof body !== 'function' || (options !== null && typeof options === 'object' && (options.skip || options.todo))) return
  queue.push({ name: String(name), body })
  if (!started) { started = true; Promise.resolve().then(runAll) }
}
export { test, test as it }
export function describe(name, options, fn) {
  const body = typeof options === 'function' ? options : fn
  if (typeof body === 'function') body()
}
export { describe as suite }
`;
/** Imports of node:test, as the record build reads them, and whether a file has one. */
const NODE_TEST_IMPORT = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])node:test\2/g;
const importsNodeTest = (text: string): boolean => /(?:\bfrom|\bimport)\s*\(?\s*["']node:test["']/.test(text);

/** `build` with the program's imports of node:test taking NODE_TEST_RUNNER, written into `dir`. The importing files' own
 * offsets move with the import's length, so their sites are not profiled (the modules they test are). */
export async function withNodeTestRunner<T>(dir: string, build: () => Promise<T>): Promise<T> {
  const runner = join(dir, "node-test.mjs");
  mkdirSync(dir, { recursive: true });
  writeFileSync(runner, NODE_TEST_RUNNER);
  const outer = getSourceRewrite(), outerIdentity = sourceRewriteIdentity();
  setSourceRewrite((path, text) => {
    const t = outer?.(path, text) ?? text;
    const r = importsNodeTest(t) ? t.replace(NODE_TEST_IMPORT, (_m, head: string, q: string) => `${head}${q}${runner}${q}`) : t;
    return r === text ? undefined : r;
  }, `project-gen node:test ${sha(NODE_TEST_RUNNER)}${outerIdentity ? ` ${outerIdentity}` : ""}`);
  try { return await build(); } finally { setSourceRewrite(outer, outerIdentity || undefined); }
}

/** A run's entry (a linked app's first piece's, unless the config names one), the root its files are named from (a
 * linked app's: the folder its pieces' entries share), and its output directory. */
export function projectGenPaths(config: Pick<ProjectGenConfig, "entry" | "root" | "out" | "linked">): { entry: string; root: string; out: string } {
  const linked = config.linked;
  const entry = resolve(config.entry ?? linked?.pieces[0]?.entry ?? "");
  const root = config.root ?? (linked ? commonRoot(linked.pieces.map((p) => p.entry)) : dirname(entry));
  return { entry, root, out: resolve(config.out ?? join(root, ".scriptw", "gen")) };
}

/** Runs project-gen. `compileRecord` builds the record build at the path it is given, with the config's options. */
export async function projectGen(config: ProjectGenConfig,
  compileRecord: (entry: string, outPath: string, options: Record<string, unknown>) => Promise<{ ok: boolean; message?: string; fences?: PartialFence[]; refusals?: readonly ScrDiagnostic[] }>,
  opts: { force?: boolean; log?: (line: string) => void } = {}): Promise<ProjectGenResult> {
  const log = opts.log ?? (() => {});
  const linked = config.linked;
  const { entry, root, out } = projectGenPaths(config);
  const deps = config.deps ?? "separate";
  const threshold = config.monomorphic ?? 0.99;
  const manifestPath = join(out, "project-gen.json");
  const configHash = sha(stable({ ...config, entry, out }));
  const onDisk = (f: string) => { try { return readFileSync(f, "utf8"); } catch { return undefined; } };

  // Up to date: the same config, and every input file as recorded.
  if (!opts.force && existsSync(manifestPath)) {
    try {
      const m = JSON.parse(readFileSync(manifestPath, "utf8"));
      const same = m.schema === MANIFEST_SCHEMA && m.config === configHash &&
        Object.entries(m.inputs as Record<string, string>).every(([f, h]) => { const t = onDisk(resolve(root, f)); return t !== undefined && sha(t) === h; }) &&
        Object.entries(m.outputs as Record<string, string>).every(([f, h]) => { const t = onDisk(join(out, f)); return t !== undefined && sha(t) === h; });
      if (same) { log(`project-gen: ${relative(process.cwd(), out) || "."} is up to date`); return { upToDate: true, out, written: [] }; }
    } catch { /* rebuild */ }
  }

  const dir = mkdtempSync(join(tmpdir(), "scriptw-project-gen-"));
  // This run reads the sources as the project checks them; the edits it plans are what turn the setting on.
  const catches = getCatchSetting();
  setCatchSetting("project");
  try {
    const t0 = Date.now();
    // What is recorded: the entry, or each piece of a linked app with its link options (profile/linked.ts).
    const partial = config.partial === false ? {} : { partial: true };
    const units: { name: string; entry: string; outPath: string; options: Record<string, unknown>; frame?: string }[] = linked
      ? linked.pieces.map((p) => ({ name: p.name, entry: resolve(p.entry), outPath: join(dir, "pieces", p.name, "app.wasm"), options: { ...pieceCompileOptions(linked, p, join(dir, "link"), config.compile ?? {}), ...partial }, ...(p.frame ? { frame: p.frame } : {}) }))
      : [{ name: "", entry, outPath: join(dir, "app.wasm"), options: { ...config.compile, ...partial } }];
    // JavaScript whose JSDoc does not type-check: with native any those types are comments (frontend/program.ts).
    const inJs = (d: ScrDiagnostic): boolean => d.code === "SC0001" && /\.[cm]?jsx?$/.test(d.loc?.file ?? "");
    const recs: Awaited<ReturnType<typeof compileRecord>>[] = [];
    for (const u of units) {
      mkdirSync(dirname(u.outPath), { recursive: true });
      const record = () => withNodeTestRunner(dir, () => compileRecord(u.entry, u.outPath, u.options));
      let one = await record();
      if (!one.ok && u.options["experimentalTsNativeAny"] === undefined && one.refusals?.some(inJs)) {
        const asked = u.options, typed = one;
        u.options = { ...u.options, experimentalTsNativeAny: true };
        one = await record();
        if (one.ok || (one.refusals?.length ?? 0) < typed.refusals!.length) {
          log(`project-gen: ${u.name ? `${u.name}: ` : ""}${typed.refusals!.filter(inJs).length} type errors in JavaScript files; read again with --native-any, which a build of this program needs too`);
          if (!linked) config = { ...config, compile: { ...config.compile, experimentalTsNativeAny: true } };
        } else { u.options = asked; one = typed; }
      }
      if (linked) log(`project-gen: ${u.name}: record build ${one.ok ? "built" : "failed"}${one.fences?.length ? `, ${one.fences.length} fenced` : ""}`);
      recs.push(one);
    }
    const failed = recs.map((r, i) => [r, units[i]!.name] as const).filter(([r]) => !r.ok);
    const rec = {
      ok: failed.length === 0,
      ...(failed.length ? { message: failed.map(([r, name]) => `${name ? `${name}: ` : ""}${r.message ?? "the build failed"}`).join("; ") } : {}),
      fences: recs.flatMap((r) => r.fences ?? []),
      refusals: recs.flatMap((r) => r.refusals ?? []),
    };
    let refused = "", refusals: RefusalReport | null = null;
    if (rec.refusals?.length) {
      const read = new Map<string, string>();
      const textOf = (f: string): string => { let t = read.get(f); if (t === undefined) read.set(f, t = withSyntaxRewritten(f, onDisk(f) ?? "")); return t; };
      const r = refusalReport(rec.refusals, (f, offset) => textOf(f).slice(0, offset).split("\n").length, (f) => relative(root, f).split(sep).join("/"));
      refusals = r;
      put(join(out, "refusals.json"), stable(r));
      refused = `${r.refusals} refusals at ${r.places} places (${r.roots} of them roots) in ${r.files.length} files, grouped in ${relative(process.cwd(), join(out, "refusals.json"))}`;
      log(`project-gen: ${refused}`);
    } else rmSync(join(out, "refusals.json"), { force: true });
    // A report was asked for, and the refusals are one: a large typed program's fenced build often does not type-check.
    if (!rec.ok && refusals && config.report) {
      const page = join(out, "report.html"), { renderRefusalReport } = await import("./report-html.js");
      put(page, renderRefusalReport(refusals, slashed(relative(process.cwd(), entry)), slashed(relative(process.cwd(), out)) || ".", new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC", rec.message ?? "the build failed"));
      log(`project-gen: report ${page} (the refusals only: the fenced build failed, so nothing was explored)`);
      if (config.report === true && !process.env["CI"]) (await import("./assistant.js")).openInBrowser(page);
      return { upToDate: false, out, written: [join(out, "refusals.json"), page] };
    }
    if (!rec.ok) throw new Error(`project-gen: the record build failed${rec.message ? `: ${rec.message}` : ""}${refused ? `\n${refused}` : ""}`);
    const fences = rec.fences;
    for (const f of fences) log(`project-gen: fenced ${f.kind} ${f.name} (${f.module ?? relative(root, f.file)}:${f.line}): ${f.code}`);
    // The site tables, one after another in piece order (the page's dump follows the same order).
    const tables = units.map((u) => JSON.parse(readFileSync(`${u.outPath}.profile-sites.json`, "utf8")) as { sites: ProfileSiteInfo[]; texts?: Record<string, string> });
    let table = { sites: tables.flatMap((t) => t.sites), texts: Object.assign({}, ...tables.map((t) => t.texts ?? {})) as Record<string, string> };
    const tRecord = Date.now() - t0;
    log(`project-gen: record build${linked ? `s of ${units.length} pieces` : ""}, ${table.sites.length} sites (${tRecord} ms)`);
    const texts = new Map<string, string>();
    for (const file of new Set(table.sites.map((x) => x.file))) { const t = onDisk(file); if (t !== undefined) texts.set(file, t); }
    const pieceSites = units.map((u, i) => ({ name: u.name, sites: tables[i]!.sites.length, ...(u.frame ? { frame: u.frame } : {}) }));
    const html = pageHtml(texts.values(), config.page ? resolve(root, config.page) : undefined, linked ? linkedLoader(linked, pieceSites) : moduleLoader());
    const lineAt = (f: string, offset: number): number => (texts.get(f) ?? onDisk(f) ?? "").slice(0, offset).split("\n").length;
    const deferred = units.flatMap((u) => { const fenceFile = onDisk(`${u.outPath}.fences.json`); return fenceFile === undefined ? [] : (JSON.parse(fenceFile) as { frontend: ScrDiagnostic[] }).frontend; });
    const served = new Map(linked
      ? [...units.map((u): [string, string] => [`/pieces/${u.name}.wasm`, u.outPath]), ...(linked.core ? [["/core.wasm", linked.core.wasm] as [string, string]] : [])]
      : [["/app.wasm", join(dir, "app.wasm")]]);
    const server = await serve(served, html);
    let run: ExploreResult;
    try { run = await explorePage({ url: server.url, ...config.explore, ...(config.package ? { package: true } : {}), ...(config.browser ? { browser: config.browser } : {}), log }); }
    finally { await server.close(); }
    const tExplore = Date.now() - t0 - tRecord;
    // A linked app: the pieces as the page started them, and one site per place.
    let linkedRun: LinkedRun | undefined;
    if (linked) {
      const merged = mergeSites(table.sites, run.dump);
      if (merged.sites.length < table.sites.length) log(`project-gen: ${table.sites.length - merged.sites.length} sites are in modules more than one piece compiles; each is one site with every piece's counts`);
      table = { ...table, sites: merged.sites };
      run = { ...run, dump: merged.dump };
      const extra = (run.extra ?? {}) as Partial<LinkedRun>;
      const errorOf = new Map((extra.pieces ?? []).map((p) => [p.name, p.error]));
      linkedRun = { pieces: pieceSites.map((p) => ({ name: p.name, sites: p.sites, ...(errorOf.get(p.name) === undefined ? {} : { error: errorOf.get(p.name)! }) })), stubbed: extra.stubbed ?? {} };
      const stubs = Object.entries(linkedRun.stubbed).sort((a, b) => b[1] - a[1]);
      if (stubs.length) log(`project-gen: ${stubs.length} function imports nothing supplied answered 0 (${stubs.filter(([, n]) => n > 0).length} of them were called): ${stubs.slice(0, 6).map(([k, n]) => `${k} ${n}`).join(", ")}${stubs.length > 6 ? ", ..." : ""}`);
      for (const p of linkedRun.pieces) if (p.error) log(`project-gen: ${p.name} threw: ${p.error}`);
    }

    // Decide each site; route it to its scope (the program, or a dependency).
    const rel = (f: string) => relative(root, f).split(sep).join("/");
    const keep = (f: string) => inScope(f, config);
    const resolvers = new Map<string, (at: number) => string | null>();
    const pkgOf = (s: ProfileSiteInfo) => {
      let r = resolvers.get(s.file);
      if (!r) resolvers.set(s.file, r = packageResolver(texts.get(s.file) ?? "", s.file));
      return r(s.start);
    };
    const scopes = new Map<string, { sites: DecidedSite[]; fns: Set<string>; reached: Set<string> }>();
    const scope = (name: string) => { let s = scopes.get(name); if (!s) scopes.set(name, s = { sites: [], fns: new Set(), reached: new Set() }); return s; };
    let functions = 0, reached = 0;
    const ran = new Map<string, RanFunction[]>();
    table.sites.forEach((s, k) => {
      const file = rel(s.file);
      if (!keep(file) || importsNodeTest(texts.get(s.file) ?? "") || resolve(s.file) === join(dir, "node-test.mjs")) return;
      const pkg = pkgOf(s);
      if (pkg !== null && deps === "exclude") return;
      const sc = scope(pkg !== null && deps === "separate" ? pkg : "");
      const base = k * SITE_SLOTS, total = run.dump.data[base] ?? 0;
      const fnKey = `${file}:${s.start}-${s.end} ${s.name ?? s.fn}`;
      if (s.kind === "entry") {
        sc.fns.add(fnKey); functions++; if (total) { sc.reached.add(fnKey); reached++; }
        if (pkg !== null) ran.set(s.file, [...(ran.get(s.file) ?? []), { start: s.start, reached: total > 0 }]);
        return;
      }
      const decided = decideRecordedSite(s, k, run.dump, threshold, rel);
      if (decided) sc.sites.push(decided);
    });

    const written: string[] = [], outputs: Record<string, string> = {};
    const emit = (name: string, text: string) => { if (put(join(out, name), text)) written.push(join(out, name)); outputs[name] = sha(text); };
    const order = (a: DecidedSite, b: DecidedSite) => a.file < b.file ? -1 : a.file > b.file ? 1 : a.start - b.start || a.kind.localeCompare(b.kind) || (a.index ?? 0) - (b.index ?? 0) || (a.side ?? 0) - (b.side ?? 0)
      || (a.op ?? "").localeCompare(b.op ?? "") || (a.param ?? "").localeCompare(b.param ?? "");
    for (const [name, sc] of [...scopes].sort(([a], [b]) => a.localeCompare(b))) {
      const counted = name ? {} : countedFunctions(join(out, "profile.json"));
      const profile: Profile = { schema: PROFILE_SCHEMA, root: ".", scope: name || "program", sites: sc.sites.sort(order), unreached: [...sc.fns].filter((f) => !sc.reached.has(f)).sort(), ...counted };
      emit(name ? `deps/${name}.json` : "profile.json", stable(profile));
    }
    // The published types of the packages compiled in, and the declaration files beside the program's own JavaScript,
    // compared with what the run saw.
    let published: ObservedParam[] = [];
    const compiledIn = config.compile?.["npmStatic"], packages = deps !== "exclude" && Array.isArray(compiledIn) ? compiledIn as string[] : [];
    const local = [...texts].flatMap(([f, text]) => {
      const js = packageOfPath(slashed(f)) ? null : /\.([cm]?)js$/.exec(f), types = js && `${f.slice(0, -js[0].length)}.d.${js[1]}ts`;
      return types && existsSync(types) ? [{ file: f, text, types }] : [];
    });
    if (config.types !== "off" && packages.length + local.length) {
      const { publishedTypes } = await import("./published-types.js");
      const { comparePublished, declarationFiles, publishedParams, publishedSignatures } = await import("../migrate/published-rules.js");
      const found = packages.length ? await publishedTypes(packages, root, { lookup: config.types ?? "npm", log }) : [], rows: unknown[] = [];
      const take = (row: object, named: string, sources: [string, string][], declarations: Iterable<readonly [string, string]>, declaredIn?: string): void => {
        const signatures = publishedSignatures(declarations);
        const params = sources.flatMap(([f, text]) => publishedParams(f, text, signatures)).map((x) => ({ ...x, file: rel(x.file), ...(declaredIn ? { declaredIn } : {}) }));
        const open = params.filter((x) => !x.documented), documented = params.length - open.length;
        // A package run calls functions with made-up values, which say nothing about what a program passes.
        const match = comparePublished(open, run.called && !declaredIn ? [] : [...scopes.values()].flatMap((sc) => sc.sites));
        // What the run saw in the program's own code becomes an edit by itself (assistant.ts).
        published.push(...(declaredIn ? [] : match.agreed), ...match.unseen);
        rows.push({ ...row, params: { documented, agreed: match.agreed.length, unseen: match.unseen.length, differ: match.differ.map((d) => ({ at: `${d.file}:${lineAt(resolve(root, d.file), d.start)}`, param: d.param, published: d.type, saw: d.saw })) } });
        log(`project-gen: types of ${named}: ${params.length} parameters typed, ${documented} of them by its JSDoc already${run.called ? `, ${open.length} new` : `, ${match.agreed.length} as the run saw them, ${match.unseen.length} it did not reach, ${match.differ.length} it saw otherwise (left out)`}`);
      };
      for (const t of found) {
        const { dir: at, ...row } = t;
        if (at === undefined) rows.push(row);
        else take(row, `${t.package}${t.types ? ` (${t.types}${t.from === "npm" ? ", from npm" : ""})` : ""}`, [...texts].filter(([f]) => packageOfPath(slashed(f)) === t.package && /\.[cm]?jsx?$/.test(f)), declarationFiles(at));
      }
      for (const { file, text, types } of local) take({ file: rel(file), types: rel(types) }, `${rel(file)} (${basename(types)})`, [[file, text]], [[types, readFileSync(types, "utf8")]], basename(types));
      const none = found.filter((t) => t.from === "none");
      if (none.length) log(`project-gen: no published types for ${none.map((t) => `${t.package} (${t.why})`).join(", ")}`);
      emit("types.json", stable(rows));
    }
    // Classes of those packages the run never used, to choose from for an intrinsics manifest's leaveOut. A package run
    // calls what it can reach with made-up values, so what it did not use says nothing.
    const unused = run.called ? [] : [...ran].flatMap(([f, fns]) => {
      const name = packageOfPath(slashed(f)), at = name ? slashed(f).lastIndexOf(`node_modules/${name}/`) : -1;
      if (name === null || at < 0) return [];
      const dir = f.slice(0, at + `node_modules/${name}`.length), { version } = JSON.parse(onDisk(join(dir, "package.json")) ?? "{}") as { version?: string };
      return version ? unusedClasses(f, texts.get(f) ?? "", fns).map((c) => ({ package: name, version, module: slashed(relative(dir, f)), ...c })) : [];
    }).sort((a, b) => b.bytes - a.bytes);
    if (unused.length) {
      emit("unused-classes.json", stable(unused));
      log(`project-gen: ${unused.length} classes of the packages compiled in never ran, the largest ${unused.slice(0, 3).map((c) => `${c.class} (${c.package}, ${Math.round(c.bytes / 1024)} KB of source)`).join(", ")}; one the program never needs can go under leaveOut in an intrinsics manifest (unused-classes.json has the entries)`);
    } else rmSync(join(out, "unused-classes.json"), { force: true });
    const { dump: _d, errors, steps, extra: _x, ...exploration } = run;
    // What those errors say: a package run counts every one its calls threw; a page run's reach the console.
    const thrown = (run.called?.errors ?? errors.map((e): [string, number] => [e, 1])).filter(([e]) => /\[SC\d+/.test(e)).map(([error, times]) => ({ error, times }));
    const throws: ThrowingCode | undefined = deferred.length ? { ...refusalReport(deferred, lineAt, rel), reached: thrown } : undefined;
    if (throws) log(`project-gen: ${throws.places} places in JavaScript the compiler refuses throw when they run; this run reached ${thrown.length}${thrown.length ? `, most often (${thrown[0]!.times}): ${thrown[0]!.error.slice(0, 160)}` : ""}`);
    const report: Report = { ...(throws ? { throws } : {}), exploration: { ...exploration, sites: table.sites.length, functions, reached }, steps, errors, fences, ...(linkedRun ? { linked: linkedRun } : {}), ms: { record: tRecord, explore: tExplore, total: Date.now() - t0 } };
    put(join(out, "report.json"), stable(report));
    const assistant = config.migrate !== undefined || (config.report !== undefined && config.report !== false) || (config.apply !== undefined && config.apply !== "none");
    // A linked app's pieces are programs of their own: the assistant checks and measures each as it builds (profile/assistant.ts).
    if (assistant) {
      const { assist } = await import("./assistant.js");
      const profiles = [...scopes].map(([name, sc]) => ({ scope: name || "program", sites: sc.sites, unreached: [...sc.fns].filter((f) => !sc.reached.has(f)) }));
      const a = await assist({ entry, root, out, options: { ...(config.migrate ? { migrate: config.migrate } : {}), ...(config.report !== undefined ? { report: config.report } : {}), ...(config.apply ? { apply: config.apply } : {}), ...(config.allowDirty ? { allowDirty: true } : {}) },
        compile: config.compile ?? {}, sites: table.sites, texts, profiles, published, exploration: report.exploration, steps, ms: { record: tRecord, explore: tExplore }, errors, log, t0,
        ...(linked ? { pieces: units.map((u) => ({ name: u.name, entry: u.entry, compile: u.options })) } : {}),
        ...(config.include?.length || config.exclude?.length ? { scope: { ...(config.include ? { include: config.include } : {}), ...(config.exclude ? { exclude: config.exclude } : {}) } } : {}) });
      for (const w of a.written) if (!written.includes(w)) written.push(w);
    }
    const inputs: Record<string, string> = {};
    // A linked app's manifests and core are inputs too: a changed link changes what the pieces import.
    const linkFiles = linked ? [...(linked.ffi ? [linked.ffi] : []), ...linked.pieces.flatMap((p) => p.manifests ?? []), ...(linked.core ? [linked.core.wasm] : [])] : [];
    for (const file of linkFiles) { const t = onDisk(file); if (t !== undefined && !texts.has(file)) texts.set(file, t); }
    for (const [file, text] of [...texts].sort(([a], [b]) => a.localeCompare(b))) inputs[rel(file)] = sha(text);
    // `root`: the directory the inputs' (and the sites') files are named from, from this file's. `compiled`: the sha256 of
    // each site file's text as the record build read it (its source rewrites applied), which a build given this run
    // compares with the text it reads (profile/observed.ts).
    const compiled = Object.fromEntries(Object.entries(table.texts ?? {}).map(([f, h]): [string, string] => [rel(f), h]).sort((x, y) => x[0].localeCompare(y[0])));
    if (put(manifestPath, stable({ schema: MANIFEST_SCHEMA, config: configHash, root: slashed(relative(out, root)) || ".", inputs, compiled, outputs }))) written.push(manifestPath);
    log(`project-gen: ${run.actions} actions, ${reached}/${functions} functions reached, ${run.stopped} (record ${tRecord} ms, explore ${tExplore} ms); ${written.length ? `wrote ${written.map((w) => relative(out, w)).join(", ")}` : "outputs unchanged"}`);
    return { upToDate: false, out, written, report };
  } finally { setCatchSetting(catches); if (process.env["SCRIPTW_PROJECT_GEN_KEEP"] === "1") log(`project-gen: kept ${dir}`); else rmSync(dir, { recursive: true, force: true }); }
}
