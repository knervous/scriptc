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
 * `// node_modules/<package>/...` comment before its code. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { FunctionDecision } from "./functions.js";
import { explorePage, type ExploreResult } from "./explore-page.js";
import { SITE_SLOTS, VALUE_KINDS, type ProfileSiteInfo } from "../ir/profile-record.js";
import type { PartialFence } from "../partial/partial.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import { getCatchSetting, setCatchSetting, withSyntaxRewritten } from "../frontend/program.js";
import { packageOfPath, packageResolver } from "./packages.js";
import type { ObservedParam } from "../migrate/profile-rules.js";
import { refusalReport, type RefusalReport } from "./refusals.js";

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
  /** Only sites in files whose project-relative path starts with one of these (default: every file). */
  include?: string[];
  /** No sites in files whose project-relative path starts with one of these. */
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
}

/** One site's decision. `type`: the kind it always (by `monomorphic`) saw; else `kinds`, what it saw, sorted. */
export interface DecidedSite extends Omit<ProfileSiteInfo, "file" | "fn"> { file: string; fn: string; type?: string; kinds?: string[] }
/** `functions`: what a counted native run showed (profile/functions.ts). `root`: the directory, from this file's, their files are
 * named from; a profile without them has ".". */
export interface Profile { schema: typeof PROFILE_SCHEMA; root: string; scope: string; sites: DecidedSite[]; unreached: string[]; functions?: FunctionDecision[] }

export interface ProjectGenResult { upToDate: boolean; out: string; written: string[]; report?: Report }
/** JavaScript the compiler refused and compiled as a runtime error (a build's fences file), grouped; and the ones this run
 * reached, with how often each threw. */
interface ThrowingCode extends RefusalReport { reached: { error: string; times: number }[] }
interface Report { throws?: ThrowingCode; exploration: Omit<ExploreResult, "dump" | "errors" | "steps"> & { sites: number; functions: number; reached: number }; steps: ExploreResult["steps"]; errors: string[]; fences: PartialFence[]; ms: { record: number; explore: number; total: number } }

const sha = (text: string | Buffer) => createHash("sha256").update(text).digest("hex");
const stable = (v: unknown) => JSON.stringify(v, null, 1) + "\n";
/** The compiler's dist root (this file is dist/profile/project-gen.js). */
const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "..");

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

function pageHtml(sources: Iterable<string>, page: string | undefined): string {
  const loader = `<script type="module">
import { instantiateWasmGc } from "/scriptw/backend/wasmgc/host.js";
const bytes = new Uint8Array(await (await fetch("/app.wasm")).arrayBuffer());
const mod = await instantiateWasmGc(bytes, { error: (...x) => console.error(...x) });
const ex = mod.instance.exports;
globalThis.__scriptwProfile = {
  coverage: () => (ex.__prof_cov ? ex.__prof_cov() : 0),
  dump: () => { if (!ex.__prof_n) return { sites: 0, data: [] }; const n = ex.__prof_n(), data = new Array(n * ${SITE_SLOTS}); for (let i = 0; i < data.length; i++) data[i] = ex.__prof_get(i); return { sites: n, data }; },
};
globalThis.__scriptwProfile.text = (e) => String(e instanceof WebAssembly.Exception && ex.exnText ? ex.exnText(e.getArg(ex.exn, 0)) : e && e.message !== undefined ? e.message : e);
try { await mod.main(); } catch (e) { console.error("main threw: " + (e instanceof WebAssembly.Exception ? globalThis.__scriptwProfile.text(e) : e)); throw e; }
</script>`;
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
async function serve(dir: string, html: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    const headers = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cache-Control": "no-store" };
    if (path === "/") { res.writeHead(200, { ...headers, "Content-Type": TYPES[".html"]! }).end(html); return; }
    const base = path.startsWith("/scriptw/") ? DIST : dir;
    const file = path === "/app.wasm" ? join(dir, "app.wasm") : path.startsWith("/scriptw/") ? join(DIST, path.slice("/scriptw/".length)) : null;
    if (!file || !resolve(file).startsWith(base) || !existsSync(file)) { res.writeHead(404, headers).end(); return; }
    res.writeHead(200, { ...headers, "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/`, close: () => new Promise((ok) => server.close(() => ok())) };
}

/** Runs project-gen. `compileRecord` builds the record build at the path it is given, with the config's options. */
export async function projectGen(config: ProjectGenConfig,
  compileRecord: (entry: string, outPath: string, options: Record<string, unknown>) => Promise<{ ok: boolean; message?: string; fences?: PartialFence[]; refusals?: readonly ScrDiagnostic[] }>,
  opts: { force?: boolean; log?: (line: string) => void } = {}): Promise<ProjectGenResult> {
  const log = opts.log ?? (() => {});
  const entry = resolve(config.entry);
  const root = config.root ?? dirname(entry);
  const out = resolve(config.out ?? join(root, ".scriptw", "gen"));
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
    const record = () => compileRecord(entry, join(dir, "app.wasm"), { ...config.compile, ...(config.partial === false ? {} : { partial: true }) });
    let rec = await record();
    // JavaScript whose JSDoc does not type-check: with native any those types are comments (frontend/program.ts).
    const inJs = (d: ScrDiagnostic): boolean => d.code === "SC0001" && /\.[cm]?jsx?$/.test(d.loc?.file ?? "");
    if (!rec.ok && config.compile?.["experimentalTsNativeAny"] === undefined && rec.refusals?.some(inJs)) {
      const asked = config, typed = rec;
      config = { ...config, compile: { ...config.compile, experimentalTsNativeAny: true } };
      rec = await record();
      if (rec.ok || (rec.refusals?.length ?? 0) < typed.refusals!.length) log(`project-gen: ${typed.refusals!.filter(inJs).length} type errors in JavaScript files; read again with --native-any, which a build of this program needs too`);
      else { config = asked; rec = typed; }
    }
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
    const fences = rec.fences ?? [];
    for (const f of fences) log(`project-gen: fenced ${f.kind} ${f.name} (${f.module ?? relative(root, f.file)}:${f.line}): ${f.code}`);
    const table = JSON.parse(readFileSync(join(dir, "app.wasm.profile-sites.json"), "utf8")) as { sites: ProfileSiteInfo[] };
    const tRecord = Date.now() - t0;
    log(`project-gen: record build, ${table.sites.length} sites (${tRecord} ms)`);
    const texts = new Map<string, string>();
    for (const file of new Set(table.sites.map((x) => x.file))) { const t = onDisk(file); if (t !== undefined) texts.set(file, t); }
    const html = pageHtml(texts.values(), config.page ? resolve(root, config.page) : undefined);
    const lineAt = (f: string, offset: number): number => (texts.get(f) ?? onDisk(f) ?? "").slice(0, offset).split("\n").length;
    const fenceFile = onDisk(join(dir, "app.wasm.fences.json"));
    const deferred = fenceFile === undefined ? [] : (JSON.parse(fenceFile) as { frontend: ScrDiagnostic[] }).frontend;
    const server = await serve(dir, html);
    let run: ExploreResult;
    try { run = await explorePage({ url: server.url, ...config.explore, ...(config.package ? { package: true } : {}), ...(config.browser ? { browser: config.browser } : {}), log }); }
    finally { await server.close(); }
    const tExplore = Date.now() - t0 - tRecord;

    // Decide each site; route it to its scope (the program, or a dependency).
    const rel = (f: string) => relative(root, f).split(sep).join("/");
    const keep = (f: string) => (!config.include || config.include.some((p) => f.startsWith(p))) && !config.exclude?.some((p) => f.startsWith(p));
    const resolvers = new Map<string, (at: number) => string | null>();
    const pkgOf = (s: ProfileSiteInfo) => {
      let r = resolvers.get(s.file);
      if (!r) resolvers.set(s.file, r = packageResolver(texts.get(s.file) ?? "", s.file));
      return r(s.start);
    };
    const scopes = new Map<string, { sites: DecidedSite[]; fns: Set<string>; reached: Set<string> }>();
    const scope = (name: string) => { let s = scopes.get(name); if (!s) scopes.set(name, s = { sites: [], fns: new Set(), reached: new Set() }); return s; };
    let functions = 0, reached = 0;
    table.sites.forEach((s, k) => {
      const file = rel(s.file);
      if (!keep(file)) return;
      const pkg = pkgOf(s);
      if (pkg !== null && deps === "exclude") return;
      const sc = scope(pkg !== null && deps === "separate" ? pkg : "");
      const base = k * SITE_SLOTS, total = run.dump.data[base] ?? 0;
      const fnKey = `${file}:${s.start}-${s.end} ${s.name ?? s.fn}`;
      if (s.kind === "entry") { sc.fns.add(fnKey); functions++; if (total) { sc.reached.add(fnKey); reached++; } return; }
      if (!total) return;
      // int32 is a number: a site that saw both is a number (a timestamp is whole or not by chance), so the decision
      // does not flip between runs on how many fractions it happened to see.
      const counts = new Map(VALUE_KINDS.map((name, j) => [name as string, run.dump.data[base + 1 + j] ?? 0]));
      if (counts.get("number")! > 0 && counts.get("int32")! > 0) { counts.set("number", counts.get("number")! + counts.get("int32")!); counts.set("int32", 0); }
      const seen = [...counts].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      const { file: _f, fn: _fn, ...info } = s;
      const decided: DecidedSite = { ...info, file, fn: s.name ?? s.fn, ...(seen[0]![1] >= threshold * total ? { type: seen[0]![0] } : { kinds: seen.map(([n]) => n).sort() }) };
      sc.sites.push(decided);
    });

    const written: string[] = [], outputs: Record<string, string> = {};
    const emit = (name: string, text: string) => { if (put(join(out, name), text)) written.push(join(out, name)); outputs[name] = sha(text); };
    const order = (a: DecidedSite, b: DecidedSite) => a.file < b.file ? -1 : a.file > b.file ? 1 : a.start - b.start || a.kind.localeCompare(b.kind) || (a.index ?? 0) - (b.index ?? 0) || (a.side ?? 0) - (b.side ?? 0);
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
    const { dump: _d, errors, steps, ...exploration } = run;
    // What those errors say: a package run counts every one its calls threw; a page run's reach the console.
    const thrown = (run.called?.errors ?? errors.map((e): [string, number] => [e, 1])).filter(([e]) => /\[SC\d+/.test(e)).map(([error, times]) => ({ error, times }));
    const throws: ThrowingCode | undefined = deferred.length ? { ...refusalReport(deferred, lineAt, rel), reached: thrown } : undefined;
    if (throws) log(`project-gen: ${throws.places} places in JavaScript the compiler refuses throw when they run; this run reached ${thrown.length}${thrown.length ? `, most often (${thrown[0]!.times}): ${thrown[0]!.error.slice(0, 160)}` : ""}`);
    const report: Report = { ...(throws ? { throws } : {}), exploration: { ...exploration, sites: table.sites.length, functions, reached }, steps, errors, fences, ms: { record: tRecord, explore: tExplore, total: Date.now() - t0 } };
    put(join(out, "report.json"), stable(report));
    if (config.migrate !== undefined || (config.report !== undefined && config.report !== false) || (config.apply !== undefined && config.apply !== "none")) {
      const { assist } = await import("./assistant.js");
      const profiles = [...scopes].map(([name, sc]) => ({ scope: name || "program", sites: sc.sites, unreached: [...sc.fns].filter((f) => !sc.reached.has(f)) }));
      const a = await assist({ entry, root, out, options: { ...(config.migrate ? { migrate: config.migrate } : {}), ...(config.report !== undefined ? { report: config.report } : {}), ...(config.apply ? { apply: config.apply } : {}), ...(config.allowDirty ? { allowDirty: true } : {}) },
        compile: config.compile ?? {}, sites: table.sites, texts, profiles, published, exploration: report.exploration, steps, ms: { record: tRecord, explore: tExplore }, errors, log, t0 });
      for (const w of a.written) if (!written.includes(w)) written.push(w);
    }
    const inputs: Record<string, string> = {};
    for (const [file, text] of [...texts].sort(([a], [b]) => a.localeCompare(b))) inputs[rel(file)] = sha(text);
    if (put(manifestPath, stable({ schema: MANIFEST_SCHEMA, config: configHash, inputs, outputs }))) written.push(manifestPath);
    log(`project-gen: ${run.actions} actions, ${reached}/${functions} functions reached, ${run.stopped} (record ${tRecord} ms, explore ${tExplore} ms); ${written.length ? `wrote ${written.map((w) => relative(out, w)).join(", ")}` : "outputs unchanged"}`);
    return { upToDate: false, out, written, report };
  } finally { setCatchSetting(catches); if (process.env["SCRIPTW_PROJECT_GEN_KEEP"] === "1") log(`project-gen: kept ${dir}`); else rmSync(dir, { recursive: true, force: true }); }
}
