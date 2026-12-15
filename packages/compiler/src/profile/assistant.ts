/* project-gen's migration assistant (docs/profile-pipeline.md, "Migration assistant: toward strict TypeScript"): after
 * the run, what the program would gain from typed edits, what still keeps it dynamic, and, when asked, the edits
 * applied, all written up as one static page.
 *
 * 1. Plan: the migration rules (migrate/engine.ts) at the configured level, each edit kept only if the program still
 *    type-checks with it.
 * 2. Measure: the program lowered twice (as the WasmGC build lowers it, nothing emitted), as written and with the kept edits, each as a partial build (code the
 *    compiler refuses is fenced, not fatal): the dynamic sites per module, the fences, and the refusals left. A dynamic
 *    site with a place in the source is the program's; one without (the dispatchers and other helpers the compiler
 *    generates) is counted apart, as generated. The edits are kept only when they lower the program's dynamic sites
 *    and add no refusal; otherwise those of the modules that lowered their own are measured alone, and kept if they
 *    lower the program's; otherwise none is applied (keptEdits).
 * 3. Apply: "none" (the default) changes nothing outside the output directory; "overlay" writes typed copies of the
 *    changed modules (the edits, and the fences of a partial build) into <out>/src/, which a build given the output
 *    directory reads in place of the unchanged sources (profile/overlay.ts); "write" writes the kept edits into the
 *    sources themselves, never the fences, refusing a file with uncommitted changes, and writes <out>/applied.patch.
 * 4. Report: <out>/assistant.json, and <out>/report.html (profile/report-html.ts), opened in the default browser unless
 *    the config says "write" or CI is set.
 *
 * A linked app (profile/linked.ts) is several programs, one per piece, each checked and measured as that piece builds
 * (its conditions, its link options). The copies, the edits and the measure are each piece's, then one: a copy is
 * kept where every piece wrote it alike; an edit some piece kept is kept unless a piece that checked it dropped it; the
 * edits lower the app when they lower the pieces' dynamic sites together and no piece gains a dynamic site or a
 * refusal. One report and one overlay for the run. */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { PartialFence } from "../partial/partial.js";
import type { ProfileSiteInfo } from "../ir/profile-record.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import { renderAssistantReport, type AssistantReport, type ModuleState } from "./report-html.js";
import { writeOverlay } from "./overlay.js";
import { programRoot, type PlannedCopy } from "./ts-copy.js";
import { packageOfPath as pkgOf } from "./packages.js";
import type { ObservedParam } from "../migrate/profile-rules.js";
import type { MigrationPlan } from "../migrate/engine.js";
import type { MigrationEdit } from "../migrate/rules.js";
import { inScope, type Scope } from "./scope.js";

export interface AssistOptions {
  /** The migration level: "exact" (the default) keeps the program's meaning; "assume" also takes edits that keep it
   * under an assumption each names. */
  migrate?: "exact" | "assume";
  /** The report page: true writes <out>/report.html and opens it in the default browser; "write" only writes it. */
  report?: boolean | "write";
  apply?: "none" | "overlay" | "write";
  /** apply "write": also write files that have uncommitted changes, or that are not under version control. */
  allowDirty?: boolean;
}

export interface AssistInput {
  entry: string;
  root: string;
  out: string;
  options: AssistOptions;
  /** The record build's compile options (the config's). */
  compile: Record<string, unknown>;
  /** The record build's site table (offsets in the sources as on disk) and the sources' texts. */
  sites: ProfileSiteInfo[];
  texts: Map<string, string>;
  /** The decided profiles (profile.json and deps/*.json). */
  profiles: { scope: string; sites: { file: string; fn: string; name?: string; param?: string; kind: string; kinds?: string[]; type?: string; start: number; end: number; index?: number }[]; unreached: string[] }[];
  /** Parameters typed by what a compiled-in package publishes, or by the declaration file beside a local module
   * (migrate/published-rules.ts). */
  published?: ObservedParam[];
  exploration: AssistantReport["exploration"];
  steps: AssistantReport["steps"];
  ms: { record: number; explore: number };
  errors: string[];
  log: (line: string) => void;
  t0: number;
  /** A linked app's pieces (profile/linked.ts), each its own program: its entry and the options it builds with. */
  pieces?: AssistPiece[];
  /** The part of the program this run works on (profile/scope.ts, paths from `root`): only its files are edited or
   * copied, and the edits are judged by its dynamic sites, with none more outside it. */
  scope?: Scope;
}

export interface AssistPiece { name: string; entry: string; compile: Record<string, unknown> }

interface Measured {
  /** dynamicSites: the program's own (a place in its source); generatedSites: the compiler's generated code's. */
  ok: boolean; refusals: number; dynamicSites: number; generatedSites: number; compileMs: number;
  at: { file: string; start: number }[];
  fences: PartialFence[];
  sources: Map<string, string>;
  diagnostics: ScrDiagnostic[];
  /** A linked app: each piece's measure (the fields above add them up), and the files two pieces' partial builds
   * fenced differently (`sources` has no text for them). */
  pieces?: (Measured & { name: string })[];
  differ?: Set<string>;
}

/** The pieces' measures as one: counts added, places and fences together. One piece: its measure. */
function combined(each: Measured[], names: readonly string[]): Measured {
  if (each.length === 1) return each[0]!;
  const sources = new Map<string, string>(), differ = new Set<string>();
  for (const m of each) for (const [f, t] of m.sources) {
    const had = sources.get(f);
    if (differ.has(f)) continue;
    if (had !== undefined && had !== t) { differ.add(f); sources.delete(f); } else sources.set(f, t);
  }
  const sum = (k: "refusals" | "dynamicSites" | "generatedSites" | "compileMs"): number => each.reduce((a, m) => a + m[k], 0);
  return { ok: each.every((m) => m.ok), refusals: sum("refusals"), dynamicSites: sum("dynamicSites"), generatedSites: sum("generatedSites"), compileMs: sum("compileMs"),
    at: each.flatMap((m) => m.at), fences: each.flatMap((m) => m.fences), sources, diagnostics: each.flatMap((m) => m.diagnostics),
    pieces: each.map((m, i) => ({ ...m, name: names[i]! })), differ };
}

const slash = (p: string): string => p.split(sep).join("/");

/** Where an offset in a file belongs: the module (for a bundle, the module esbuild marked before it) and its package. */
function moduleResolver(file: string, text: string, root: string): (at: number) => { module: string; pkg: string | null } {
  const own = slash(relative(root, file));
  const nm = (p: string) => { const k = p.lastIndexOf("node_modules/"); return k >= 0 ? p.slice(k) : p; };
  if (pkgOf(slash(file)) !== null) { const m = { module: nm(slash(file)), pkg: pkgOf(slash(file)) }; return () => m; }
  const marks: [number, { module: string; pkg: string | null }][] = [];
  for (const m of text.matchAll(/^\/\/ (\S+\.(?:[cm]?js|[cm]?ts|jsx|tsx))$/gm)) marks.push([m.index!, { module: nm(m[1]!), pkg: pkgOf(m[1]!) }]);
  const whole = { module: own, pkg: null };
  if (!marks.length) return () => whole;
  return (at) => {
    let lo = 0, hi = marks.length - 1, best = whole as { module: string; pkg: string | null };
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (marks[mid]![0] <= at) { best = marks[mid]![1]; lo = mid + 1; } else hi = mid - 1; }
    return best;
  };
}

/** Whether a location is a place in a source file (profile/dynamic-sites.ts, which counts the program's own sites). */
export { programSite } from "./dynamic-sites.js";

/** Whether a build with edits is worth applying over the build as written: fewer of the program's own dynamic sites,
 * and no refusal more. */
export function lowersProgram(before: { ok: boolean; refusals: number; dynamicSites: number }, after: { ok: boolean; refusals: number; dynamicSites: number }): boolean {
  return after.ok && after.dynamicSites < before.dynamicSites && after.refusals <= before.refusals;
}

/** `outside`: with a scope, the dynamic sites outside it (`dynamicSites` then counts those inside). */
type Counted = { ok: boolean; refusals: number; dynamicSites: number; outside?: number };
/** lowersProgram over a linked app's pieces: their dynamic sites together, and no piece with a dynamic site or a refusal
 * more (a piece's own build is what ships). One piece: lowersProgram. With a scope, `dynamicSites` are the scope's, and
 * no piece may have more outside it either. */
export function lowersPieces(before: readonly Counted[], after: readonly Counted[]): boolean {
  const sum = (xs: readonly Counted[]): Counted => ({ ok: xs.every((x) => x.ok), refusals: xs.reduce((a, x) => a + x.refusals, 0), dynamicSites: xs.reduce((a, x) => a + x.dynamicSites, 0) });
  return lowersProgram(sum(before), sum(after)) && after.every((a, i) => a.dynamicSites <= before[i]!.dynamicSites && a.refusals <= before[i]!.refusals && (a.outside ?? 0) <= (before[i]!.outside ?? 0));
}

const editKey = (e: MigrationEdit): string => `${resolve(e.file)}|${e.start}|${e.end}|${e.text}`;
/** The pieces' plans as one: the edits some piece kept, unless a piece that checked them dropped them (a module two
 * pieces compile is edited only where both programs type-check), in file order without overlaps. */
export function mergePlans(plans: readonly MigrationPlan[]): MigrationPlan {
  if (plans.length === 1) return plans[0]!;
  const droppedBy = new Map<string, { edit: MigrationEdit; reason: string }>();
  for (const p of plans) for (const d of p.dropped) if (!droppedBy.has(editKey(d.edit))) droppedBy.set(editKey(d.edit), d);
  const kept = new Map<string, MigrationEdit>();
  for (const p of plans) for (const e of p.kept) if (!droppedBy.has(editKey(e)) && !kept.has(editKey(e))) kept.set(editKey(e), e);
  const ordered = [...kept.values()].sort((a, b) => resolve(a.file).localeCompare(resolve(b.file)) || a.start - b.start || a.end - b.end);
  const merged: MigrationEdit[] = [], dropped = [...droppedBy.values()];
  for (const e of ordered) {
    const last = merged[merged.length - 1];
    if (last && resolve(last.file) === resolve(e.file) && (e.start < last.end || (e.start === last.start && e.start === e.end))) dropped.push({ edit: e, reason: "another piece's edit takes its place" });
    else merged.push(e);
  }
  return { kept: merged, dropped, baseline: plans.reduce((a, p) => a + p.baseline, 0), checks: plans.reduce((a, p) => a + p.checks, 0), catchesAnnotated: plans.every((p) => p.catchesAnnotated),
    ...(plans[0]!.before ? { before: plans[0]!.before } : {}) };
}

/** The pieces' TypeScript copies as one: a copy every piece wrote alike (each checked it in its own program); the others
 * left out, with the pieces' reasons. */
export function mergeCopies(per: readonly { copies: Map<string, PlannedCopy>; leftOut: { file: string; why: string }[] }[], names: readonly string[], root: string): { copies: Map<string, PlannedCopy>; leftOut: { file: string; why: string }[] } {
  if (per.length === 1) return per[0]!;
  const leftOut = new Map<string, { file: string; why: string }>();
  for (const [i, p] of per.entries()) for (const l of p.leftOut) if (!leftOut.has(l.file)) leftOut.set(l.file, { file: l.file, why: `${names[i]}: ${l.why}` });
  const copies = new Map<string, PlannedCopy>();
  for (const file of new Set(per.flatMap((p) => [...p.copies.keys()]))) {
    const each = per.map((p) => p.copies.get(file));
    const first = each[0];
    if (first && each.every((c) => c !== undefined && c.text === first.text)) { copies.set(file, first); continue; }
    const rel = slash(relative(root, file));
    if (!leftOut.has(rel)) leftOut.set(rel, { file: rel, why: `the pieces' programs do not type it alike (${names.filter((_, i) => each[i]?.text !== first?.text || each[i] === undefined).join(", ")} differ)` });
  }
  return { copies, leftOut: [...leftOut.values()] };
}

/** The changed files whose own dynamic sites went down with the edits (`counted` maps a file to where its edited text was
 * measured: a TypeScript copy's path, else itself). */
export function filesThatLowered(files: readonly string[], before: readonly { file: string }[], after: readonly { file: string }[], counted: (file: string) => string): string[] {
  const tally = (at: readonly { file: string }[]) => { const m = new Map<string, number>(); for (const d of at) m.set(d.file, (m.get(d.file) ?? 0) + 1); return m; };
  const b = tally(before), a = tally(after);
  return files.filter((f) => (a.get(counted(f)) ?? 0) < (b.get(f) ?? 0));
}

/** The program lowered as the WasmGC build lowers it, as a partial build, with `rewrite` (the edits) applied: its dynamic sites, where they are,
 * and what was fenced. */
async function measure(entry: string, compileOptions: Record<string, unknown>, rewrite: ((path: string, text: string) => string | undefined) | null): Promise<Measured> {
  const { compile } = await import("../index.js");
  const { setSourceRewrite } = await import("../frontend/program.js");
  const { dynamicCensus } = await import("./dynamic-sites.js");
  const dir = mkdtempSync(join(tmpdir(), "scriptw-assistant-"));
  let at: { file: string; start: number }[] = [];
  let generated = 0;
  setSourceRewrite(rewrite);
  const t0 = Date.now();
  try {
    const r = await compile(entry, {
      browser: true, dynModel: "native", conditions: ["wasmgc"], ...compileOptions,
      outputKind: "wasmgc", outDir: dir, outPath: join(dir, "out.wasm"), partial: true,
      // The program's own sites, where they are; the compiler's generated code's apart (profile/dynamic-sites.ts).
      objectIrSink: (mod: import("../ir/ir.js").IrModule) => {
        const census = dynamicCensus(mod);
        at = census.at.map((d) => ({ file: resolve(d.file), start: d.start }));
        generated = census.generated;
      },
    } as never) as { ok: boolean; diagnostics?: ScrDiagnostic[]; partial?: PartialFence[]; partialSources?: Map<string, string> };
    const fences = r.partial ?? [];
    return { ok: r.ok, refusals: fences.length + (r.ok ? 0 : (r.diagnostics?.length ?? 1)), dynamicSites: at.length, generatedSites: generated, compileMs: Date.now() - t0, at, fences,
      sources: r.partialSources ?? new Map(), diagnostics: r.ok ? [] : (r.diagnostics ?? []) };
  } finally { setSourceRewrite(null); rmSync(dir, { recursive: true, force: true }); }
}

/** A scope as the log and the report say it. */
const scopeText = (s: Scope): string => [...(s.include?.length ? [s.include.join(", ")] : ["everything"]), ...(s.exclude?.length ? [`but ${s.exclude.join(", ")}`] : [])].join(" ");

/** Opens a file in the default browser, detached (the run does not wait for it). */
export function openInBrowser(file: string): void {
  const [cmd, args] = process.platform === "darwin" ? ["open", [file]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", file]] : ["xdg-open", [file]];
  try { spawn(cmd, args as string[], { detached: true, stdio: "ignore" }).on("error", () => {}).unref(); } catch { /* no browser: the path is logged */ }
}

/** Whether `file` may be written: under version control and without uncommitted changes (or `allowDirty`). */
function writable(file: string, allowDirty: boolean): string | null {
  const git = spawnSync("git", ["status", "--porcelain", "--", file], { cwd: dirname(file), encoding: "utf8" });
  if (git.error || git.status !== 0) return allowDirty ? null : "not under version control (--allow-dirty writes it anyway)";
  if (git.stdout.trim() !== "" && !allowDirty) return "has uncommitted changes (commit or stash them first, or --allow-dirty)";
  return null;
}

/** The change from `before` to `after` texts as one unified patch, paths relative to `root` (git diff --no-index). */
function patchOf(root: string, changes: { file: string; before: string; after: string }[]): string | null {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-patch-"));
  try {
    for (const c of changes) {
      const rel = slash(relative(root, c.file));
      for (const [side, text] of [["a", c.before], ["b", c.after]] as const) { mkdirSync(dirname(join(dir, side, rel)), { recursive: true }); writeFileSync(join(dir, side, rel), text); }
    }
    const r = spawnSync("git", ["diff", "--no-index", "--no-color", "a", "b"], { cwd: dir, encoding: "utf8" });
    if (r.error || (r.status !== 0 && r.status !== 1)) return null;
    return r.stdout.replace(/^(diff --git |--- |\+\+\+ )a\/a\//gm, "$1a/").replace(/ b\/b\//g, " b/").replace(/^\+\+\+ b\/b\//gm, "+++ b/");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** `run` with the TypeScript copies as files of the program. */
async function withCopiesAsync<T>(copies: Map<string, PlannedCopy>, outer: ReadonlyMap<string, string>, set: (files: ReadonlyMap<string, string> | null) => unknown, run: () => Promise<T>): Promise<T> {
  if (copies.size === 0) return run();
  set(new Map([...outer, ...[...copies.values()].map((c): [string, string] => [c.as, c.text])]));
  try { return await run(); } finally { set(outer.size ? outer : null); }
}

/** Runs the assistant after a project-gen run. Answers the files written. */
export async function assist(input: AssistInput): Promise<{ written: string[]; report: AssistantReport }> {
  const { entry, root, out, options, log } = input;
  // The programs: the entry, or each piece of a linked app, checked with the settings that piece builds with.
  const programs: AssistPiece[] = input.pieces ?? [{ name: "", entry, compile: input.compile }];
  const settle = async (p: AssistPiece): Promise<void> => { if (input.pieces) await (await import("../index.js")).useBuildSettings(p.entry, p.compile); };
  // The scope: the files this run may edit, and the dynamic sites it is judged by.
  const scope = input.scope?.include?.length || input.scope?.exclude?.length ? input.scope : undefined;
  const scoped = (file: string): boolean => inScope(slash(relative(root, resolve(file))), scope);
  const level = options.migrate ?? "exact";
  const apply = options.apply ?? "none";
  const { planMigration, sourceRewriteFor, applyEdits } = await import("../migrate/engine.js");
  const written: string[] = [];
  const disk = (f: string): string => input.texts.get(f) ?? (existsSync(f) ? readFileSync(f, "utf8") : "");

  const tEdits = Date.now();
  const npmStatic = input.compile["npmStatic"];
  // Types from the run: the program's parameters that always saw one primitive kind (not the dependencies').
  const { profileParamEdits } = await import("../migrate/profile-rules.js");
  const programSites = input.profiles.filter((p) => p.scope === "program").flatMap((p) => p.sites).filter((s) => scoped(resolve(root, s.file)));
  // The program's JavaScript modules the run typed, as TypeScript copies (profile/ts-copy.ts): unless the edits go into
  // the sources, where JSDoc carries them.
  const { planCopies } = await import("./ts-copy.js");
  const { setVirtualSources, virtualSourcesNow } = await import("../frontend/input-tracker.js");
  const perPiece: { copies: Map<string, PlannedCopy>; leftOut: { file: string; why: string }[] }[] = [];
  if (apply !== "write") for (const p of programs) {
    await settle(p);
    perPiece.push(await planCopies({
      entry: p.entry, root, files: input.texts, level, log, ...(Array.isArray(npmStatic) ? { npmStatic: npmStatic as string[] } : {}),
      sites: programSites.map((s) => ({ ...s, file: resolve(root, s.file) })),
      declared: (input.published ?? []).filter((x) => x.declaredIn).map((x) => ({ ...x, file: resolve(root, x.file) })),
    }));
  }
  const { copies, leftOut } = apply === "write" ? { copies: new Map<string, PlannedCopy>(), leftOut: [] as { file: string; why: string }[] } : mergeCopies(perPiece, programs.map((p) => p.name), root);
  const copied = (f: string) => copies.has(resolve(f));
  const fromRun = profileParamEdits(root, programSites as never[], disk).filter((e) => !copied(e.file));
  // And the packages' own, from their published types, with what the declaration files beside local JavaScript add.
  fromRun.push(...profileParamEdits(root, input.published ?? [], disk, true).filter((e) => !copied(e.file)));
  // The copies are files of the program from here on: the plan, the measure with the edits, the overlay.
  const outerVirtual = virtualSourcesNow();
  const withCopies = <T>(run: () => T): T => {
    if (copies.size === 0) return run();
    setVirtualSources(new Map([...outerVirtual, ...[...copies.values()].map((c): [string, string] => [c.as, c.text])]));
    try { return run(); } finally { setVirtualSources(outerVirtual.size ? outerVirtual : null); }
  };
  let byCopy = new Map([...copies].map(([file, c]) => [c.as, file]));
  const planned = async (): Promise<MigrationPlan> => {
    const plans: MigrationPlan[] = [];
    for (const p of programs) {
      await settle(p);
      plans.push(withCopies(() => planMigration(programRoot(p.entry, byCopy.keys()), { level, extraEdits: fromRun, skipFiles: new Set(byCopy.keys()), ...(scope ? { only: scoped } : {}), ...(Array.isArray(npmStatic) ? { npmStatic: npmStatic as string[] } : {}) })));
    }
    return mergePlans(plans);
  };
  let plan = await planned();
  let msEdits = Date.now() - tEdits;
  log(`project-gen: ${plan.kept.length} typed edit${plan.kept.length === 1 ? "" : "s"} kept, ${plan.dropped.length} dropped (${plan.checks} type checks, ${msEdits} ms)`);

  const tMeasure = Date.now();
  // Each program measured with its own options; a linked app's measures added up (`pieces` keeps each).
  const measureAll = async (copiesAs: string[], rewrite: ((path: string, text: string) => string | undefined) | null): Promise<Measured> => {
    const each: Measured[] = [];
    for (const p of programs) each.push(await measure(programRoot(p.entry, copiesAs), p.compile, rewrite));
    return combined(each, programs.map((p) => p.name));
  };
  const before = await measureAll([], null);
  const measureWith = (edits: typeof plan.kept, withCopies: Map<string, PlannedCopy>): Promise<Measured> =>
    edits.length || withCopies.size
      ? withCopiesAsync(withCopies, outerVirtual, setVirtualSources, () => measureAll([...withCopies.values()].map((c) => c.as), edits.length ? sourceRewriteFor(edits) : null))
      : Promise.resolve(before);
  // With a scope, a measure's dynamic sites are the scope's own, and those outside it count apart.
  const inside = (m: Measured): number => m.at.filter((d) => scoped(d.file)).length;
  const judged = (m: Measured): Counted => (scope ? { ok: m.ok, refusals: m.refusals, dynamicSites: inside(m), outside: m.dynamicSites - inside(m) } : m);
  const lowers = (b: Measured, a: Measured): boolean => lowersPieces((b.pieces ?? [b]).map(judged), (a.pieces ?? [a]).map(judged));
  let after = await measureWith(plan.kept, copies);
  // A copy the compiler fences is worse than its module as it was (the fenced code throws where the module ran): it
  // is left out, and the rest planned and measured again.
  for (let round = 0; round < 4; round++) {
    const fenced = [...copies].filter(([, c]) => after.fences.some((f) => resolve(f.file) === c.as));
    if (fenced.length === 0) break;
    for (const [file, c] of fenced) {
      const f = after.fences.find((x) => resolve(x.file) === c.as)!;
      copies.delete(file);
      leftOut.push({ file: slash(relative(root, file)), why: `the compiler refuses its TypeScript copy: ${f.code} ${f.message.slice(0, 160)} (${f.name}, line ${f.line})` });
      log(`project-gen: ${slash(relative(root, c.as))} left out: the compiler refuses it (${f.code} at line ${f.line}: ${f.message.slice(0, 120)})`);
    }
    byCopy = new Map([...copies].map(([file, c]) => [c.as, file]));
    const t = Date.now();
    plan = await planned();
    msEdits += Date.now() - t;
    after = await measureWith(plan.kept, copies);
  }
  // Kept only when they lower the program's dynamic sites (docs/profile-pipeline.md, "Adaptation"): an edit that
  // type-checks can still leave the program as dynamic or more (a typed parameter converted at every untyped caller).
  let keptEdits = plan.kept, keptCopies = copies;
  let withheld: AssistantReport["withheld"];
  if ((keptEdits.length || keptCopies.size) && !lowers(before, after)) {
    const tried = after;
    const files = [...new Set([...keptEdits.map((e) => resolve(e.file)), ...keptCopies.keys()])];
    const lowered = filesThatLowered(files, before.at, tried.at, (f) => keptCopies.get(f)?.as ?? f);
    let alone: Measured | null = null;
    if (lowered.length > 0 && lowered.length < files.length) {
      const subsetEdits = keptEdits.filter((e) => lowered.includes(resolve(e.file)));
      const subsetCopies = new Map([...keptCopies].filter(([f]) => lowered.includes(f)));
      alone = await measureWith(subsetEdits, subsetCopies);
      if (lowers(before, alone)) { keptEdits = subsetEdits; keptCopies = subsetCopies; after = alone; }
    }
    if (!lowers(before, after)) {
      // A linked app: the pieces the edits made more dynamic, or refused more of.
      const worse = (tried.pieces ?? []).filter((a, i) => a.dynamicSites > before.pieces![i]!.dynamicSites || a.refusals > before.pieces![i]!.refusals)
        .map((a) => { const b = before.pieces!.find((x) => x.name === a.name)!; return `${a.name} ${b.dynamicSites} -> ${a.dynamicSites}${a.refusals > b.refusals ? `, refusals ${b.refusals} -> ${a.refusals}` : ""}`; });
      const outsideRose = scope && judged(tried).outside! > judged(before).outside! ? `; outside the scope ${judged(before).outside} -> ${judged(tried).outside}` : "";
      withheld = {
        reason: (scope ? `the edits did not lower the dynamic sites in the scope (${scopeText(scope)}): ${inside(before)} as written, ${inside(tried)} with them${outsideRose}` : `the edits did not lower the program's dynamic sites: ${before.dynamicSites} as written, ${tried.dynamicSites} with them`) +
          (alone ? `, ${alone.dynamicSites} with those of the ${lowered.length} module${lowered.length === 1 ? "" : "s"} that lowered their own` : "") +
          (tried.refusals > before.refusals ? `; refusals ${before.refusals} -> ${tried.refusals}` : "") +
          (worse.length ? `; pieces made worse: ${worse.join("; ")}` : ""),
        edits: plan.kept.length, copies: copies.size, measured: { dynamicSites: tried.dynamicSites, refusals: tried.refusals },
      };
      keptEdits = []; keptCopies = new Map(); after = before;
    } else {
      log(`project-gen: kept the edits of the ${lowered.length} of ${files.length} modules that lowered their own dynamic sites`);
    }
  }
  const msMeasure = Date.now() - tMeasure;
  log(`project-gen: dynamic sites ${before.dynamicSites} -> ${after.dynamicSites} (and ${before.generatedSites} -> ${after.generatedSites} in generated code), fences ${before.fences.length} -> ${after.fences.length} (${msMeasure} ms)`);
  if (scope) log(`project-gen: in the scope (${scopeText(scope)}): dynamic sites ${inside(before)} -> ${inside(after)}; outside it ${before.dynamicSites - inside(before)} -> ${after.dynamicSites - inside(after)}`);
  if (withheld) log(`project-gen: no edit applied: ${withheld.reason}`);

  // The sources as edited.
  const editsOf = new Map<string, typeof plan.kept>();
  for (const e of keptEdits) { const l = editsOf.get(e.file) ?? []; l.push(e); editsOf.set(e.file, l); }
  const edited = (f: string): string => { const l = editsOf.get(f); return l ? applyEdits(disk(f), l) : disk(f); };

  // Modules: the record build's sites, the edited build's dynamic sites and fences, each where it belongs.
  type Row = AssistantReport["modules"][number];
  const modules = new Map<string, Row>();
  const row = (m: { module: string; pkg: string | null }): Row => {
    let r = modules.get(m.module);
    if (!r) modules.set(m.module, r = { file: m.module, pkg: m.pkg, state: "dynamic", sites: 0, dynamicSites: 0, fenced: [] });
    return r;
  };
  const resolvers = new Map<string, ReturnType<typeof moduleResolver>>();
  const where = (file: string, at: number, text: (f: string) => string) => {
    const key = `${text === disk ? "a" : "b"}|${file}`;
    let r = resolvers.get(key);
    if (!r) resolvers.set(key, r = moduleResolver(file, text(file), root));
    return r(at);
  };
  // (Member sites, the receivers the build's guards read, are not sites a type is written at.)
  for (const s of input.sites) if (s.kind !== "entry" && s.kind !== "member") row(where(resolve(s.file), s.start, disk)).sites++;
  for (const d of after.at) if (d.file) row(where(d.file, d.start, edited)).dynamicSites++;
  for (const f of after.fences) {
    const file = resolve(f.file);
    const m = f.module ? { module: f.module.slice(Math.max(0, f.module.lastIndexOf("node_modules/"))), pkg: pkgOf(f.module) } : where(file, 0, edited);
    row(m).fenced.push({ line: f.line, code: f.code, message: `${f.name}: ${f.message}` });
  }
  for (const r of modules.values()) r.state = (r.fenced.length ? "fenced" : r.dynamicSites === 0 ? "static" : "dynamic") as ModuleState;

  // Refusals: the fences by code and message, and anything the partial build could not fence.
  const groups = new Map<string, AssistantReport["refusals"][number]>();
  const group = (code: string, message: string, loc: string, hint?: string) => {
    const k = `${code}|${message}`;
    let g = groups.get(k);
    if (!g) groups.set(k, g = { code, message, ...(hint ? { hint } : {}), locations: [] });
    g.locations.push(loc);
  };
  for (const f of after.fences) group(f.code, f.message, `${f.module ?? slash(relative(root, f.file))}:${f.line} ${f.name}`);
  for (const d of after.diagnostics) group(d.code, d.message, d.loc?.file ? slash(relative(root, d.loc.file)) : "(no location)", (d as { hint?: string }).hint);

  // Apply.
  const applied: AssistantReport["applied"] = { overlay: [], written: [], refused: [], stale: [] };
  if (apply === "overlay") {
    // A file two pieces fenced differently has no one fenced text: its overlay copy carries the edits alone, and each
    // piece's build fences it again as that build refuses it.
    const differ = new Set([...(after.differ ?? [])].map((f) => resolve(f)));
    if (differ.size) log(`project-gen: ${differ.size} file${differ.size === 1 ? "" : "s"} the pieces fence differently: the overlay carries ${differ.size === 1 ? "its" : "their"} edits without fences (${[...differ].slice(0, 3).map((f) => slash(relative(root, f))).join(", ")}${differ.size > 3 ? ", ..." : ""})`);
    const fencesIn = (f: string) => (differ.has(resolve(f)) ? 0 : after.fences.filter((x) => resolve(x.file) === f).length);
    const overlay = new Map<string, { base: string; text: string; edits: number; fences: number; as?: string }>();
    for (const f of new Set([...editsOf.keys(), ...[...after.sources.keys()].map((x) => resolve(x))])) {
      if (byCopy.has(f)) continue;
      overlay.set(f, { base: disk(f), text: after.sources.get(f) ?? edited(f), edits: editsOf.get(f)?.length ?? 0, fences: fencesIn(f) });
    }
    for (const [f, c] of keptCopies) overlay.set(f, { base: c.base, text: after.sources.get(c.as) ?? c.text, edits: c.kept.length, fences: fencesIn(c.as), as: c.as });
    applied.overlay = writeOverlay(out, root, overlay, plan.catchesAnnotated).map((p) => slash(relative(out, p)));
    written.push(...applied.overlay.map((p) => join(out, p)));
  } else {
    // This run's output directory holds no overlay unless asked for one.
    writeOverlay(out, root, new Map());
  }
  if (apply === "write") {
    const changes: { file: string; before: string; after: string }[] = [];
    for (const [file] of editsOf) {
      const why = writable(file, options.allowDirty === true);
      if (why) { applied.refused.push({ file: slash(relative(root, file)), reason: why }); log(`project-gen: not written: ${slash(relative(root, file))}, ${why}`); continue; }
      const text = edited(file);
      writeFileSync(file, text);
      changes.push({ file, before: disk(file), after: text });
      applied.written.push(slash(relative(root, file)));
      written.push(file);
    }
    const patch = changes.length ? patchOf(root, changes) : null;
    if (patch) { writeFileSync(join(out, "applied.patch"), patch); applied.patch = "applied.patch"; written.push(join(out, "applied.patch")); }
  }

  const counts = (m: Measured) => ({ ok: m.ok, refusals: m.refusals, dynamicSites: m.dynamicSites, generatedSites: m.generatedSites, compileMs: m.compileMs });
  // The report's sites are where a type can be written: not the member sites (receivers the build's guards read).
  const all = input.profiles.flatMap((p) => p.sites).filter((s) => s.kind !== "member");
  const report: AssistantReport = {
    entry: slash(relative(process.cwd(), entry)) || entry,
    out: slash(relative(process.cwd(), out)) || ".",
    when: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    level, apply,
    exploration: input.exploration,
    steps: input.steps,
    ms: { record: input.ms.record, explore: input.ms.explore, edits: msEdits, measure: msMeasure, total: Date.now() - input.t0 },
    profile: { sites: all.length, typed: all.filter((s) => s.type).length, polymorphic: all.filter((s) => s.kinds).map((s) => ({ file: s.file, fn: s.fn, name: s.param ?? s.name ?? s.kind, kinds: s.kinds! })) },
    modules: [...modules.values()].sort((a, b) => (a.pkg === null) !== (b.pkg === null) ? (a.pkg === null ? -1 : 1) : a.file.localeCompare(b.file)),
    copies: [...copies].map(([file, c]) => ({ file: slash(relative(root, file)), as: slash(relative(root, c.as)), functions: c.functions, ...(keptCopies.has(file) ? {} : { withheld: true as const }),
      kept: c.kept.map((e) => ({ line: e.line, rule: e.rule, text: e.summary })), dropped: c.dropped.map(({ edit, reason }) => ({ line: edit.line, rule: edit.rule, reason })), left: c.left,
      rewrites: [...new Map(c.rewrites.map((e) => [`${e.rule}|${e.summary}`, { line: e.line, rule: e.rule, text: e.summary }])).values()],
      classes: c.classes })),
    copiesLeftOut: leftOut,
    edits: {
      kept: keptEdits.map((e) => ({ file: slash(relative(root, e.file)), line: e.line, rule: e.rule, text: e.summary })),
      dropped: [...plan.dropped.map(({ edit, reason }) => ({ file: slash(relative(root, edit.file)), line: edit.line, rule: edit.rule, reason })),
        ...plan.kept.filter((e) => !keptEdits.includes(e)).map((e) => ({ file: slash(relative(root, e.file)), line: e.line, rule: e.rule, reason: "type-checks, but did not lower the program's dynamic sites" }))],
      assumptions: [...new Set([...keptEdits, ...[...keptCopies.values()].flatMap((c) => [...c.rewrites, ...c.kept])].flatMap((e) => (e.assumption ? e.assumption.split("; ") : [])))],
    },
    measure: { before: counts(before), after: counts(after),
      ...(before.pieces ? { pieces: before.pieces.map((b, i) => ({ name: b.name, before: counts(b), after: counts(after.pieces?.[i] ?? b) })) } : {}) },
    ...(withheld ? { withheld } : {}),
    ...(scope ? { scope: { include: [...(scope.include ?? [])], exclude: [...(scope.exclude ?? [])], before: inside(before), after: inside(after), outsideBefore: before.dynamicSites - inside(before), outsideAfter: after.dynamicSites - inside(after) } } : {}),
    refusals: [...groups.values()].sort((a, b) => b.locations.length - a.locations.length),
    unreached: input.profiles.flatMap((p) => p.unreached),
    applied,
    errors: input.errors,
  };
  writeFileSync(join(out, "assistant.json"), JSON.stringify(report, null, 1) + "\n");
  written.push(join(out, "assistant.json"));
  if (options.report !== undefined && options.report !== false) {
    const page = join(out, "report.html");
    writeFileSync(page, renderAssistantReport(report));
    written.push(page);
    log(`project-gen: report ${page}`);
    if (options.report === true && !process.env["CI"]) openInBrowser(page);
  }
  return { written, report };
}
