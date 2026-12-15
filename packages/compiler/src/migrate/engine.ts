/* The migration engine: runs the rules (rules.ts) over a program's source files and the packages it compiles in, keeps the edits that still
 * type-check, and either reports them, writes them into the sources, or hands them to a build as a preprocessor.
 *
 * Levels, from the least free:
 *   check   report what each rule would change; nothing is written.
 *   exact   edits that keep the program's meaning observably.
 *   assume  also edits that keep it under a named assumption, and may tighten static types.
 * Every edit is verified the same way: the program is type-checked once as written (the baseline) and again with the
 * edits applied through the checker's file shadow (frontend/program.ts setSourceRewrite). A diagnostic the baseline
 * did not have is pinned on the edit containing it, else found by trial (dropping the nearest edits one at a time until
 * it goes away, at most MAX_TRIALS); that edit falls back to its
 * exact form when it has one, or is dropped, and the check runs again until nothing new appears. A new diagnostic in a
 * file with no edits (a tightened type flowing out through an export) drops every assume edit still kept. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkPreflight, getCatchSetting, loadProgram, projectCatchIsAny, setCatchSetting, setSourceRewrite, withSyntaxRewritten } from "../frontend/program-node.js";
import { parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import { virtualSource } from "../frontend/input-tracker.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import type * as ts from "../frontend/ts7/adapter.js";
import { RULES, type MigrationEdit } from "./rules.js";
import { TYPED_RULES } from "./typed-rules.js";
import { packageOfPath } from "../profile/packages.js";
import { refusalReport, type RefusalReport } from "../profile/refusals.js";

export type MigrationLevel = "exact" | "assume";

export interface MigrationPlan {
  /** The edits that type-check, per file in order. */
  kept: MigrationEdit[];
  /** Edits the rules proposed and the check refused (or that were above the level), with why. */
  dropped: { edit: MigrationEdit; reason: string }[];
  /** Diagnostics the program had before any edit (they do not count against the edits). */
  baseline: number;
  /** Those diagnostics, grouped (profile/refusals.ts). */
  before?: RefusalReport;
  /** Type-checks run. */
  checks: number;
  /** The project types catch variables `any`, and the kept edits annotate each one that needs it: with them applied the
   * program means the same with `useUnknownInCatchVariables` on. */
  catchesAnnotated: boolean;
}

export interface MigrationOptions {
  level?: MigrationLevel;
  /** Only these rules (ids); default all. */
  rules?: readonly string[];
  npmStatic?: Iterable<string>;
  /** More candidate edits, checked like the rules' own (project-gen's types from a run, migrate/profile-rules.ts). */
  extraEdits?: readonly MigrationEdit[];
  /** Files the rules leave alone (project-gen's TypeScript copies, which carry their own edits). */
  skipFiles?: ReadonlySet<string>;
  /** Only edits to files this accepts are proposed at all (project-gen's scope, profile/scope.ts): the type check
   * judges the edits that may apply, not more. */
  only?: (file: string) => boolean;
}

/** How many kinds of the program's own diagnostics a report names. */
const SHOWN_GROUPS = 8;

const SOURCE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
/** The files the rules cover: the program's own sources, and those of the packages the build compiles in. */
const covered = (file: string, packages: ReadonlySet<string>): boolean => {
  if (!SOURCE.test(file) || /\.d\.(ts|mts|cts)$/.test(file)) return false;
  const pkg = packageOfPath(file);
  return pkg === null || packages.has(pkg);
};
const kindOf = (file: string): "ts" | "tsx" | "js" | "jsx" => /\.tsx$/.test(file) ? "tsx" : /\.jsx$/.test(file) ? "jsx" : /\.(ts|mts|cts)$/.test(file) ? "ts" : "js";

/** `text` with `edits` (one file's, non-overlapping) applied. */
export function applyEdits(text: string, edits: readonly MigrationEdit[]): string {
  let out = "", at = 0;
  for (const e of [...edits].sort((a, b) => a.start - b.start)) {
    if (e.start < at) continue; // overlapping: the earlier edit wins
    out += text.slice(at, e.start) + e.text;
    at = e.end;
  }
  return out + text.slice(at);
}

/** The checker's view of the program with `edits` applied, as a source rewrite for setSourceRewrite. */
export function sourceRewriteFor(edits: readonly MigrationEdit[]): (path: string, text: string) => string | undefined {
  const byFile = new Map<string, MigrationEdit[]>();
  for (const e of edits) { const list = byFile.get(e.file) ?? []; list.push(e); byFile.set(e.file, list); }
  return (path, text) => { const list = byFile.get(resolve(path)); return list ? applyEdits(text, list) : undefined; };
}

/** Offsets of the text the checker reads as offsets of the file on disk. The frontend rewrites some syntax before the
 * check (type-only imports, parameter decorators, JSX), which moves what follows; the rewrites keep every line's number.
 * An offset on a line that was rewritten has no place on disk (null), and neither has any when the line counts differ. */
export function offsetsOnDisk(checked: string, disk: string): (at: number) => number | null {
  if (checked === disk) return (at) => at;
  const starts = (text: string): number[] => { const out = [0]; for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) out.push(i + 1); return out; };
  const from = starts(checked), to = starts(disk);
  if (from.length !== to.length) return () => null;
  const line = (text: string, at: readonly number[], k: number): string => text.slice(at[k], at[k + 1] ?? text.length);
  return (at) => {
    let lo = 0, hi = from.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (from[mid]! <= at) lo = mid; else hi = mid - 1; }
    return line(checked, from, lo) === line(disk, to, lo) ? to[lo]! + at - from[lo]! : null;
  };
}

/** The source files the rules cover, as the checker loads them, and the typed
 * rules' edits (typed-rules.ts), which read that load's checker. */
function programFiles(entry: string, npmStatic: Iterable<string> | undefined, typedRules: readonly string[] | null): { files: string[]; typed: MigrationEdit[]; unplaced: MigrationEdit[] } {
  const packages = new Set(npmStatic ?? []);
  const load = loadProgram(entry, { npmStatic: packages });
  try {
    checkPreflight(load);
    const sfs = load.moduleOrder.filter((sf: { fileName: string }) => covered(resolve(sf.fileName), packages));
    const files = [...new Set(sfs.map((sf: { fileName: string }) => resolve(sf.fileName)))];
    const rules = TYPED_RULES.filter((r) => typedRules === null || typedRules.includes(r.id));
    const typed: MigrationEdit[] = [], unplaced: MigrationEdit[] = [];
    if (rules.length) {
      const checker = load.program.getTypeChecker();
      const ctxFiles = sfs.map((sf: ts.SourceFile & { fileName: string; text: string }) => ({ sf, text: sf.text, fileName: resolve(sf.fileName) }));
      const onDisk = new Map<string, (at: number) => number | null>();
      const toDisk = (file: string): ((at: number) => number | null) => {
        const known = onDisk.get(file);
        if (known) return known;
        const map = offsetsOnDisk(ctxFiles.find((f) => f.fileName === file)!.text, virtualSource(file) ?? readFileSync(file, "utf8"));
        onDisk.set(file, map);
        return map;
      };
      const moved = (edit: MigrationEdit): MigrationEdit | null => {
        const start = toDisk(edit.file)(edit.start), end = toDisk(edit.file)(edit.end);
        const fallback = edit.fallback ? moved(edit.fallback) : undefined;
        if (start === null || end === null || fallback === null) return null;
        return { ...edit, start, end, ...(fallback ? { fallback } : {}) };
      };
      for (const rule of rules) for (const edit of rule.findTyped({ checker, files: ctxFiles })) {
        const placed = moved(edit);
        if (placed) typed.push(placed);
        else unplaced.push(edit);
      }
    }
    return { files, typed, unplaced };
  } finally { load.dispose(); }
}

/** The program's type-check diagnostics, under the settings the migration plan checks with. */
export function programDiagnostics(entry: string, npmStatic?: Iterable<string>): ScrDiagnostic[] {
  const catches = getCatchSetting();
  setCatchSetting("refused");
  try { return diagnosticsWith(resolve(entry), [], npmStatic); } finally { setCatchSetting(catches); }
}

/** The type-check diagnostics with `edits` applied. */
function diagnosticsWith(entry: string, edits: readonly MigrationEdit[], npmStatic: Iterable<string> | undefined): ScrDiagnostic[] {
  setSourceRewrite(edits.length ? sourceRewriteFor(edits) : null);
  const load = loadProgram(entry, { npmStatic: npmStatic ?? [] });
  try { return checkPreflight(load); }
  finally { load.dispose(); setSourceRewrite(null); }
}

/** Where an edit sits in the edited text of its file: [start, end) shifted by the edits before it. */
function editedSpans(edits: readonly MigrationEdit[]): Map<MigrationEdit, { start: number; end: number }> {
  const spans = new Map<MigrationEdit, { start: number; end: number }>();
  const byFile = new Map<string, MigrationEdit[]>();
  for (const e of edits) { const list = byFile.get(e.file) ?? []; list.push(e); byFile.set(e.file, list); }
  for (const list of byFile.values()) {
    let shift = 0;
    for (const e of [...list].sort((a, b) => a.start - b.start)) {
      spans.set(e, { start: e.start + shift, end: e.start + shift + e.text.length });
      shift += e.text.length - (e.end - e.start);
    }
  }
  return spans;
}

/** Trials per diagnostic outside every edit (each a type check). */
const MAX_TRIALS = 8;

const keyOf = (d: ScrDiagnostic): string => `${d.code}|${resolve(d.loc.file)}|${d.message}`;

/** Plans the migration of `entry`'s program: the rules' edits, verified against the type checker. */
export function planMigration(entry: string, opts: MigrationOptions = {}): MigrationPlan {
  // The edits are checked with the setting on, whatever build asks.
  const catches = getCatchSetting();
  setCatchSetting("refused");
  try { return plan(resolve(entry), opts); } finally { setCatchSetting(catches); }
}

function plan(entry: string, opts: MigrationOptions): MigrationPlan {
  const level = opts.level ?? "exact";
  const rules = RULES.filter((r) => !opts.rules || opts.rules.includes(r.id));
  const dropped: MigrationPlan["dropped"] = [];
  let candidates: MigrationEdit[] = [];
  const keep = (edit: MigrationEdit) => {
    if (opts.skipFiles?.has(resolve(edit.file)) || (opts.only && !opts.only(resolve(edit.file)))) return;
    const chosen = edit.level === "assume" && level === "exact" ? edit.fallback : edit;
    if (chosen) candidates.push(chosen);
    else dropped.push({ edit, reason: `needs --level assume (${edit.assumption ?? "an assumption"})` });
  };
  const loaded = programFiles(entry, opts.npmStatic, opts.rules ? [...opts.rules] : null);
  const catchIsAny = projectCatchIsAny();
  for (const edit of loaded.typed) keep(edit);
  for (const edit of loaded.unplaced) dropped.push({ edit, reason: "its line is rewritten before the check, so it has no place in the file" });
  for (const edit of opts.extraEdits ?? []) { if (opts.only && !opts.only(resolve(edit.file))) continue; const chosen = edit.level === "assume" && level === "exact" ? edit.fallback : edit; if (chosen) candidates.push(chosen); else dropped.push({ edit, reason: `needs --level assume (${edit.assumption ?? "an assumption"})` }); }
  for (const file of loaded.files) {
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    const sf = parseSourceFile(file, text, kindOf(file));
    for (const rule of rules) if (!rule.catchIsAny || catchIsAny) for (const edit of rule.find(sf, text, file)) keep(edit);
  }
  // Overlapping candidates: the first in the file keeps its place. Two that insert at one place overlap too.
  candidates.sort((a, b) => a.file.localeCompare(b.file) || a.start - b.start);
  candidates = candidates.filter((e, k) => {
    const before = candidates[k - 1];
    return k === 0 || before!.file !== e.file || before!.end < e.start || (before!.end === e.start && !(before!.start === before!.end && e.start === e.end));
  });

  let checks = 0;
  const baselineDiags = diagnosticsWith(entry, [], opts.npmStatic); checks++;
  const baseline = new Map<string, number>();
  for (const d of baselineDiags) baseline.set(keyOf(d), (baseline.get(keyOf(d)) ?? 0) + 1);
  if (candidates.some((e) => e.forUnknown)) {
    // (The checker's offsets are into the text it read; its lines are the file's.)
    const lines = new Map<string, number[]>();
    for (const d of baselineDiags) {
      if (d.code !== "SC0001" || !/'unknown'/.test(d.message) || !existsSync(d.loc.file)) continue;
      const file = resolve(d.loc.file);
      lines.set(file, [...(lines.get(file) ?? []), withSyntaxRewritten(file, readFileSync(file, "utf8")).slice(0, d.loc.start).split("\n").length]);
    }
    candidates = candidates.filter((e) => !e.forUnknown || lines.get(e.file)?.some((line) => e.forUnknown!.from <= line && line <= e.forUnknown!.to));
  }

  let kept = candidates;
  for (let round = 0; round < 64 && kept.length; round++) {
    const diags = diagnosticsWith(entry, kept, opts.npmStatic); checks++;
    const left = new Map(baseline);
    const fresh = diags.filter((d) => { const n = left.get(keyOf(d)) ?? 0; if (n > 0) { left.set(keyOf(d), n - 1); return false; } return true; });
    if (fresh.length === 0) break;
    const spans = editedSpans(kept);
    const blamed = new Map<MigrationEdit, ScrDiagnostic>();
    const blame = (e: MigrationEdit, d: ScrDiagnostic) => { if (!blamed.has(e)) blamed.set(e, d); };
    // A diagnostic inside an edit is that edit's. One outside every edit (a use far from the declaration an edit
    // tightened) is found by trial: drop the candidates one at a time, nearest first, and keep the first whose removal
    // makes it go away; the others stay.
    const fresher = (edits: readonly MigrationEdit[]): Set<string> => {
      const after = diagnosticsWith(entry, edits, opts.npmStatic); checks++;
      const rest = new Map(baseline);
      return new Set(after.filter((x) => { const n = rest.get(keyOf(x)) ?? 0; if (n > 0) { rest.set(keyOf(x), n - 1); return false; } return true; }).map(keyOf));
    };
    for (const d of fresh) {
      const file = resolve(d.loc.file);
      const inFile = kept.filter((e) => e.file === file);
      const containing = inFile.find((e) => spans.get(e)!.start <= d.loc.start && spans.get(e)!.end >= d.loc.start);
      if (containing) { blame(containing, d); continue; }
      if ([...blamed.values()].some((x) => keyOf(x) === keyOf(d))) continue;
      const byDistance = (list: MigrationEdit[]) => list.sort((a, b) => Math.abs(spans.get(a)!.start - d.loc.start) - Math.abs(spans.get(b)!.start - d.loc.start));
      const candidates = [...byDistance(inFile.filter((e) => spans.get(e)!.start <= d.loc.start)), ...byDistance(inFile.filter((e) => spans.get(e)!.start > d.loc.start)),
        ...kept.filter((e) => e.file !== file && e.level === "assume")].slice(0, MAX_TRIALS);
      const culprit = candidates.find((c) => !fresher(kept.filter((e) => e !== c)).has(keyOf(d)));
      if (culprit) blame(culprit, d);
      else for (const e of candidates) if (e.level === "assume") blame(e, d);
    }
    if (blamed.size === 0) { for (const e of kept) blame(e, fresh[0]!); }
    const reason = (e: MigrationEdit) => { const d = blamed.get(e)!; return `the type check reported ${d.code} "${d.message.slice(0, 140)}"`; };
    kept = kept.flatMap((e) => {
      if (!blamed.has(e)) return [e];
      dropped.push({ edit: e, reason: reason(e) + (e.fallback ? "; kept its exact form instead" : "") });
      return e.fallback ? [e.fallback] : [];
    });
  }
  const catchesAnnotated = catchIsAny && rules.some((r) => r.catchIsAny) && !dropped.some(({ edit }) => edit.rule === "catch-any");
  const checked = new Map<string, string>();
  const textOf = (f: string): string => { let t = checked.get(f); if (t === undefined) checked.set(f, t = existsSync(f) ? readFileSync(f, "utf8") : ""); return t; };
  const before = refusalReport(baselineDiags, (f, offset) => textOf(f).slice(0, offset).split("\n").length, (f) => resolve(f));
  return { kept, dropped, baseline: baselineDiags.length, before, checks, catchesAnnotated };
}

/** Writes a plan's edits into the source files; answers the files written. A package's files are never written: its
 * edits reach a build as it compiles (compile({ migrate })). */
export function writeMigration(plan: MigrationPlan): string[] {
  const byFile = new Map<string, MigrationEdit[]>();
  for (const e of plan.kept) { if (packageOfPath(e.file) !== null) continue; const list = byFile.get(e.file) ?? []; list.push(e); byFile.set(e.file, list); }
  for (const [file, edits] of byFile) writeFileSync(file, applyEdits(readFileSync(file, "utf8"), edits));
  return [...byFile.keys()];
}

/** A plan as text: each kept edit as a one-line summary and a before/after, then what was dropped. */
export function formatMigration(plan: MigrationPlan, cwd = process.cwd()): string {
  const rel = (f: string) => f.startsWith(cwd + "/") ? f.slice(cwd.length + 1) : f;
  const out: string[] = [];
  const texts = new Map<string, string>();
  const textOf = (f: string) => texts.get(f) ?? (texts.set(f, readFileSync(f, "utf8")), texts.get(f)!);
  for (const e of plan.kept) {
    out.push(`${rel(e.file)}:${e.line}  [${e.rule}, ${e.level}]  ${e.summary}${e.assumption ? `\n    assumes: ${e.assumption}` : ""}`);
    // Whole lines: the edit's lines before, and the same lines with the edit applied.
    const text = textOf(e.file);
    const from = text.lastIndexOf("\n", e.start - 1) + 1, to = text.indexOf("\n", e.end) < 0 ? text.length : text.indexOf("\n", e.end);
    for (const l of text.slice(from, to).split("\n")) out.push(`    - ${l}`);
    for (const l of (text.slice(from, e.start) + e.text + text.slice(e.end, to)).split("\n")) out.push(`    + ${l}`);
  }
  for (const { edit, reason } of plan.dropped) out.push(`${rel(edit.file)}:${edit.line}  not applied [${edit.rule}, ${edit.level}] ${edit.summary}: ${reason}`);
  out.push(`${plan.kept.length} edit${plan.kept.length === 1 ? "" : "s"} kept, ${plan.dropped.length} not applied; ${plan.checks} type checks (the program had ${plan.baseline} diagnostic${plan.baseline === 1 ? "" : "s"} before)`);
  for (const g of plan.before?.groups.slice(0, SHOWN_GROUPS) ?? []) out.push(`    ${g.places} place${g.places === 1 ? "" : "s"}, ${g.code}: ${g.example.replace(cwd + "/", "")}`);
  if ((plan.before?.groups.length ?? 0) > SHOWN_GROUPS) out.push(`    and ${plan.before!.groups.length - SHOWN_GROUPS} more kinds`);
  return out.join("\n");
}

/** A plan as the JSON a build writes beside its output (`<out>.migrate.json`). */
export function migrationManifest(plan: MigrationPlan, level: MigrationLevel): unknown {
  const entry = (e: MigrationEdit) => ({ rule: e.rule, level: e.level, file: e.file, line: e.line, summary: e.summary, ...(e.assumption ? { assumption: e.assumption } : {}) });
  return { level, applied: plan.kept.map(entry), notApplied: plan.dropped.map(({ edit, reason }) => ({ ...entry(edit), reason })), typeChecks: plan.checks, diagnosticsBefore: plan.baseline };
}

/** What the compiler makes of a program: whether it compiles, its refusals, and its dynamic sites (expressions whose
 * value is a dynamic value, `dyn.*`/`js.*` runtime calls, and conversions across the typed/dynamic boundary) in the
 * lowered IR. Fewer dynamic sites is what a migration is for: the type check cannot see it, since an `any` flowing in
 * type-checks against any annotation. `dynamicSites` are the program's own; `generatedSites` those of the code the
 * compiler generates (profile/dynamic-sites.ts), which edits to the sources move only indirectly. */
export interface MigrationMeasure { ok: boolean; refusals: number; dynamicSites: number; generatedSites: number }

/** The compiler's measure of `entry`'s program as written and with `plan`'s edits applied, compiled to IR with `options`
 * (the build's own options; outputKind and paths are set here). */
export async function measureMigration(entry: string, plan: MigrationPlan, options: Record<string, unknown> = {}): Promise<{ before: MigrationMeasure; after: MigrationMeasure }> {
  const { compile } = await import("../index.js");
  const { dynamicCensus } = await import("../profile/dynamic-sites.js");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const measure = async (edits: readonly MigrationEdit[]): Promise<MigrationMeasure> => {
    const dir = mkdtempSync(join(tmpdir(), "scriptw-migrate-measure-"));
    let dynamicSites = 0, generatedSites = 0;
    setSourceRewrite(edits.length ? sourceRewriteFor(edits) : null);
    try {
      // A browser build is measured as the WasmGC lane lowers it (its defaults differ from a plain IR build's).
      const wasmgc = (options as { browser?: boolean }).browser === true;
      const result = await compile(resolve(entry), { ...options, outputKind: wasmgc ? "wasmgc" : "ir", outDir: dir, outPath: join(dir, wasmgc ? "out.wasm" : "out.ir"),
        objectIrSink: (mod: import("../ir/ir.js").IrModule) => {
          const census = dynamicCensus(mod);
          dynamicSites = census.own;
          generatedSites = census.generated;
        } } as never) as { ok: boolean; diagnostics?: unknown[] };
      return { ok: result.ok, refusals: result.ok ? 0 : (result.diagnostics?.length ?? 1), dynamicSites, generatedSites };
    } finally { setSourceRewrite(null); rmSync(dir, { recursive: true, force: true }); }
  };
  return { before: await measure([]), after: await measure(plan.kept) };
}
