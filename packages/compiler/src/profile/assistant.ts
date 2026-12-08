/* project-gen's migration assistant (docs/profile-pipeline.md, "Migration assistant: toward strict TypeScript"): after
 * the run, what the program would gain from typed edits, what still keeps it dynamic, and, when asked, the edits
 * applied, all written up as one static page.
 *
 * 1. Plan: the migration rules (migrate/engine.ts) at the configured level, each edit kept only if the program still
 *    type-checks with it.
 * 2. Measure: the program lowered twice (as the WasmGC build lowers it, nothing emitted), as written and with the kept edits, each as a partial build (code the
 *    compiler refuses is fenced, not fatal): the dynamic sites per module, the fences, and the refusals left.
 * 3. Apply: "none" (the default) changes nothing outside the output directory; "overlay" writes typed copies of the
 *    changed modules (the edits, and the fences of a partial build) into <out>/src/, which a build given the output
 *    directory reads in place of the unchanged sources (profile/overlay.ts); "write" writes the kept edits into the
 *    sources themselves, never the fences, refusing a file with uncommitted changes, and writes <out>/applied.patch.
 * 4. Report: <out>/assistant.json, and <out>/report.html (profile/report-html.ts), opened in the default browser unless
 *    the config says "write" or CI is set. */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { PartialFence } from "../partial/partial.js";
import type { ProfileSiteInfo } from "../ir/profile-record.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import { renderAssistantReport, type AssistantReport, type ModuleState } from "./report-html.js";
import { writeOverlay } from "./overlay.js";
import { packageOfPath as pkgOf } from "./packages.js";
import type { ObservedParam } from "../migrate/profile-rules.js";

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
  profiles: { scope: string; sites: { file: string; fn: string; name?: string; param?: string; kind: string; kinds?: string[]; type?: string }[]; unreached: string[] }[];
  /** Parameters typed by what a compiled-in package publishes, or by the declaration file beside a local module
   * (migrate/published-rules.ts). */
  published?: ObservedParam[];
  exploration: AssistantReport["exploration"];
  steps: AssistantReport["steps"];
  ms: { record: number; explore: number };
  errors: string[];
  log: (line: string) => void;
  t0: number;
}

interface Measured {
  ok: boolean; refusals: number; dynamicSites: number; compileMs: number;
  at: { file: string; start: number }[];
  fences: PartialFence[];
  sources: Map<string, string>;
  diagnostics: ScrDiagnostic[];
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

/** The program lowered as the WasmGC build lowers it, as a partial build, with `rewrite` (the edits) applied: its dynamic sites, where they are,
 * and what was fenced. */
async function measure(entry: string, compileOptions: Record<string, unknown>, rewrite: ((path: string, text: string) => string | undefined) | null): Promise<Measured> {
  const { compile } = await import("../index.js");
  const { setSourceRewrite } = await import("../frontend/program.js");
  const { everyModuleNode } = await import("../ir/traverse.js");
  const dir = mkdtempSync(join(tmpdir(), "scriptw-assistant-"));
  let at: { file: string; start: number }[] = [];
  setSourceRewrite(rewrite);
  const t0 = Date.now();
  try {
    const r = await compile(entry, {
      browser: true, dynModel: "native", conditions: ["wasmgc"], ...compileOptions,
      outputKind: "wasmgc", outDir: dir, outPath: join(dir, "out.wasm"), partial: true,
      objectIrSink: (mod: Parameters<typeof everyModuleNode>[0]) => {
        at = [];
        everyModuleNode(mod, {
          expr: (e) => {
            const t = (e as { type?: { kind?: string } }).type?.kind;
            const fn = (e as { fn?: unknown }).fn;
            if (t === "dyn" || e.kind === "dynFrom" || e.kind === "dynCheck" || e.kind === "jsMarshal" || (e.kind === "libCall" && typeof fn === "string" && /^(dyn|js)\./.test(fn))) {
              const loc = (e as { loc?: { file?: string; start?: number } }).loc;
              at.push({ file: loc?.file ? resolve(loc.file) : "", start: loc?.start ?? 0 });
            }
            return true;
          },
          stmt: () => true,
          type: () => true,
        });
      },
    } as never) as { ok: boolean; diagnostics?: ScrDiagnostic[]; partial?: PartialFence[]; partialSources?: Map<string, string> };
    const fences = r.partial ?? [];
    return { ok: r.ok, refusals: fences.length + (r.ok ? 0 : (r.diagnostics?.length ?? 1)), dynamicSites: at.length, compileMs: Date.now() - t0, at, fences,
      sources: r.partialSources ?? new Map(), diagnostics: r.ok ? [] : (r.diagnostics ?? []) };
  } finally { setSourceRewrite(null); rmSync(dir, { recursive: true, force: true }); }
}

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

/** Runs the assistant after a project-gen run. Answers the files written. */
export async function assist(input: AssistInput): Promise<{ written: string[]; report: AssistantReport }> {
  const { entry, root, out, options, log } = input;
  const level = options.migrate ?? "exact";
  const apply = options.apply ?? "none";
  const { planMigration, sourceRewriteFor, applyEdits } = await import("../migrate/engine.js");
  const written: string[] = [];
  const disk = (f: string): string => input.texts.get(f) ?? (existsSync(f) ? readFileSync(f, "utf8") : "");

  const tEdits = Date.now();
  const npmStatic = input.compile["npmStatic"];
  // Types from the run: the program's parameters that always saw one primitive kind (not the dependencies').
  const { profileParamEdits } = await import("../migrate/profile-rules.js");
  const fromRun = profileParamEdits(root, input.profiles.filter((p) => p.scope === "program").flatMap((p) => p.sites as never[]), disk);
  // And the packages' own, from their published types, with what the declaration files beside local JavaScript add.
  fromRun.push(...profileParamEdits(root, input.published ?? [], disk, true));
  const plan = planMigration(entry, { level, extraEdits: fromRun, ...(Array.isArray(npmStatic) ? { npmStatic: npmStatic as string[] } : {}) });
  const msEdits = Date.now() - tEdits;
  log(`project-gen: ${plan.kept.length} typed edit${plan.kept.length === 1 ? "" : "s"} kept, ${plan.dropped.length} dropped (${plan.checks} type checks, ${msEdits} ms)`);

  const tMeasure = Date.now();
  const before = await measure(entry, input.compile, null);
  const after = plan.kept.length ? await measure(entry, input.compile, sourceRewriteFor(plan.kept)) : before;
  const msMeasure = Date.now() - tMeasure;
  log(`project-gen: dynamic sites ${before.dynamicSites} -> ${after.dynamicSites}, fences ${before.fences.length} -> ${after.fences.length} (${msMeasure} ms)`);

  // The sources as edited.
  const editsOf = new Map<string, typeof plan.kept>();
  for (const e of plan.kept) { const l = editsOf.get(e.file) ?? []; l.push(e); editsOf.set(e.file, l); }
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
  for (const s of input.sites) if (s.kind !== "entry") row(where(resolve(s.file), s.start, disk)).sites++;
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
    const copies = new Map<string, { base: string; text: string; edits: number; fences: number }>();
    const fencesIn = (f: string) => after.fences.filter((x) => resolve(x.file) === f).length;
    for (const f of new Set([...editsOf.keys(), ...[...after.sources.keys()].map((x) => resolve(x))]))
      copies.set(f, { base: disk(f), text: after.sources.get(f) ?? edited(f), edits: editsOf.get(f)?.length ?? 0, fences: fencesIn(f) });
    applied.overlay = writeOverlay(out, root, copies, plan.catchesAnnotated).map((p) => slash(relative(out, p)));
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

  const all = input.profiles.flatMap((p) => p.sites);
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
    edits: {
      kept: plan.kept.map((e) => ({ file: slash(relative(root, e.file)), line: e.line, rule: e.rule, text: e.summary })),
      dropped: plan.dropped.map(({ edit, reason }) => ({ file: slash(relative(root, edit.file)), line: edit.line, rule: edit.rule, reason })),
      assumptions: [...new Set(plan.kept.flatMap((e) => (e.assumption ? [e.assumption] : [])))],
    },
    measure: { before: { ok: before.ok, refusals: before.refusals, dynamicSites: before.dynamicSites, compileMs: before.compileMs }, after: { ok: after.ok, refusals: after.refusals, dynamicSites: after.dynamicSites, compileMs: after.compileMs } },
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
