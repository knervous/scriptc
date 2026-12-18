/* The project-gen check: a dry run of project-gen inside every command-line build that was not given its results
 * (`build` and `run` without --profile).
 *
 * The build lowers the program anyway. Between that and code generation the check counts what project-gen is for, so it
 * costs one pass over the functions and no second compile:
 *   - untyped code: the program's functions that take or return a value without a type (`any`, or plain JavaScript);
 *   - refused code: the places the compiler refuses, when the build stops on them.
 * Past a limit it says so, with the project-gen command to run. Nothing is stopped or changed.
 *
 * What was decided for a program is kept in the build cache, by entry file: that project-gen ran (the warning is then one
 * line), or that its owner skipped the check (--skip-project-gen, once), which every later build mentions in one line
 * until --check-project-gen. A lost cache brings the check back. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { buildCacheRoot, prepareBuildCacheRoot } from "../backend/build-cache.js";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import { walkPreorder } from "../frontend/ts7/ast.js";
import { SyntaxKind } from "../frontend/ts7/enums.js";
import { parseSourceFile } from "../frontend/ts7/source-parser-node.js";
import type { IrModule } from "../ir/ir.js";
import { authoredNames } from "../ir/profile-record.js";
import { packageOfPath, packageResolver } from "./packages.js";
import type { ProjectGenConfig } from "./project-gen.js";
import { refusalReport, type RefusalReport } from "./refusals.js";

/** The limits. Measured on programs whose speed is known: typed ones (the samples, plain DOM, LUI) have one
 * untyped function at most; plain JavaScript (Solid, Preact, Vue, React, three.js) has at least 79, and 86% of them. */
export const CHECK_LIMITS = { untypedFunctions: 50, untypedShare: 0.5, refusedPlaces: 10 } as const;

const readText = (file: string): string | undefined => { try { return readFileSync(file, "utf8"); } catch { return undefined; } };

interface Count { functions: number; untyped: number }
/** The functions of the program ("" in `scopes`) and of each package compiled in; `byFile`, the program's own files'. */
export interface UntypedSurvey extends Count { scopes: ({ name: string } & Count)[]; byFile?: ({ file: string } & Count)[] }

interface AnyNode { readonly kind: number; getStart(): number; readonly [field: string]: any }
const kindOf = (file: string): "ts" | "tsx" | "js" | "jsx" => (/\.tsx$/.test(file) ? "tsx" : /\.jsx$/.test(file) ? "jsx" : /\.[cm]?js$/.test(file) ? "js" : "ts");

/** The functions of a file written with an untyped parameter or result, by start. A page build without native any keeps
 * `any` and the page's own objects in one form (jsval), so there the source says which it was. */
function untypedInSource(file: string, text: string): Set<number> {
  const js = /^jsx?$/.test(kindOf(file)), found = new Set<number>();
  const isAny = (type: AnyNode | undefined, absent: boolean): boolean => (type === undefined ? absent : type.kind === SyntaxKind.AnyKeyword);
  walkPreorder(parseSourceFile(file, text, kindOf(file)) as never, (node) => {
    const n = node as unknown as AnyNode;
    if (n["body"] && Array.isArray(n["parameters"]?.["nodes"]) && (isAny(n["type"], false) || (n["parameters"]["nodes"] as AnyNode[]).some((p) => isAny(p["type"], js)))) found.add(n.getStart());
  });
  return found;
}

/** Counts the untyped functions of a lowered program. A generic function's instances are one function. */
export function surveyUntyped(mod: IrModule): UntypedSurvey {
  const seen = new Map<string, { scope: string; untyped: boolean }>();
  const files = new Map<string, { pkg: (at: number) => string | null; written?: Set<number>; text: string }>();
  const nameOf = authoredNames(mod);
  for (const f of mod.functions) {
    if (nameOf(f) === undefined) continue;
    const { file, start } = f.loc;
    let source = files.get(file);
    if (!source) { const text = readText(file) ?? ""; files.set(file, source = { text, pkg: packageResolver(text, file) }); }
    const types = [...f.params.filter((p) => p.name !== "this").map((p) => p.type), f.returnType];
    const untyped = types.some((t) => t.kind === "dyn")
      || (types.some((t) => t.kind === "jsval") && (source.written ??= untypedInSource(file, source.text)).has(start));
    const key = `${file}:${start}`, at = seen.get(key);
    if (at) at.untyped ||= untyped;
    else seen.set(key, { scope: source.pkg(start) ?? "", untyped });
  }
  const scopes = new Map<string, Count>(), all: Count = { functions: 0, untyped: 0 }, perFile = new Map<string, Count>();
  for (const [key, { scope, untyped }] of seen) {
    let c = scopes.get(scope);
    if (!c) scopes.set(scope, c = { functions: 0, untyped: 0 });
    const counted = [c, all];
    if (scope === "") { const file = key.slice(0, key.lastIndexOf(":")); let f = perFile.get(file); if (!f) perFile.set(file, f = { functions: 0, untyped: 0 }); counted.push(f); }
    for (const x of counted) { x.functions++; if (untyped) x.untyped++; }
  }
  return { ...all, scopes: [...scopes].map(([name, c]) => ({ name, ...c })).sort((a, b) => b.untyped - a.untyped || (a.name < b.name ? -1 : 1)),
    byFile: [...perFile].map(([file, c]) => ({ file, ...c })).sort((a, b) => (a.file < b.file ? -1 : 1)) };
}

/** Whether the program is past the limit: as a whole, or in its own code alone. */
export function mostlyUntyped(s: UntypedSurvey): boolean {
  const past = (c: Count | undefined): boolean => !!c && c.untyped >= CHECK_LIMITS.untypedFunctions && c.untyped >= c.functions * CHECK_LIMITS.untypedShare;
  return past(s) || past(s.scopes.find((c) => c.name === ""));
}

const n = (x: number): string => x.toLocaleString("en-US");
const plural = (x: number, one: string): string => `${n(x)} ${one}${x === 1 ? "" : "s"}`;

export function untypedText(s: UntypedSurvey): string {
  const where = s.scopes.filter((c) => c.untyped > 0), shown = where.slice(0, 4).map((c) => `${c.name || "the program's own code"} ${n(c.untyped)}`);
  if (where.length > 4) shown.push(`${where.length - 4} more`);
  return `${n(s.untyped)} of ${plural(s.functions, "function")} take or return a value without a type${shown.length ? ` (${shown.join(", ")})` : ""}`;
}

/** A refusal project-gen can work through: code the compiler does not take, or a type error in a JavaScript file. The
 * program's own type errors in TypeScript are its author's. */
const forProjectGen = (d: ScrDiagnostic): boolean => /^SC[12]\d{3}$/.test(d.code) || (d.code === "SC0001" && /\.[cm]?jsx?$/.test(d.loc?.file ?? ""));
export function surveyRefused(diagnostics: readonly ScrDiagnostic[]): RefusalReport {
  const texts = new Map<string, string>();
  const textOf = (f: string): string => { let t = texts.get(f); if (t === undefined) texts.set(f, t = readText(f) ?? ""); return t; };
  return refusalReport(diagnostics.filter(forProjectGen),
    (f, offset) => textOf(f).slice(0, offset).split("\n").length, (f) => f);
}
export const refusedText = (r: RefusalReport): string => `the compiler refuses code at ${plural(r.roots, "place")} in ${plural(r.files.length, "file")}`;

/** What is remembered for one program, in the build cache. */
interface CheckRecord { schema: "scriptw-project-gen-check/1"; entry: string; skipped?: string; ran?: { at: string; out: string; packages: string[] } }
const realEntry = (entry: string): string => { try { return realpathSync(entry); } catch { return resolve(entry); } };
const recordPath = (root: string, entry: string): string => join(root, "project-gen", `${createHash("sha256").update(entry).digest("hex")}.json`);

export function readCheckRecord(entry: string): CheckRecord {
  const at = realEntry(entry), root = buildCacheRoot(), none: CheckRecord = { schema: "scriptw-project-gen-check/1", entry: at };
  if (root === null) return none;
  try {
    const path = recordPath(root, at), record = JSON.parse(readFileSync(path, "utf8")) as CheckRecord;
    if (record.schema !== none.schema || record.entry !== at) return none;
    // The cache drops its oldest files first: a record in use stays.
    try { utimesSync(path, new Date(), new Date()); } catch { /* read-only cache */ }
    return record;
  } catch { return none; }
}

/** Writes a program's record. Answers whether it was kept (no cache, or one that cannot be written: false). */
async function writeCheckRecord(record: CheckRecord): Promise<boolean> {
  const root = await prepareBuildCacheRoot(buildCacheRoot());
  if (root === null) return false;
  try {
    const path = recordPath(root, record.entry);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(record, null, 1) + "\n", { mode: 0o600 });
    return true;
  } catch { return false; }
}

/** Remembers that project-gen ran for a program, with the packages it compiled in. */
export async function noteProjectGenRan(entry: string, out: string, packages: readonly string[]): Promise<void> {
  await writeCheckRecord({ ...readCheckRecord(entry), ran: { at: new Date().toISOString().slice(0, 10), out: resolve(out), packages: [...packages].sort() } });
}

export interface ProjectGenCheckOptions {
  /** The packages the build compiles in, and the flags that say how it reads `any` (for the command it recommends). */
  packages?: readonly string[];
  nativeAny?: boolean;
  /** --skip-project-gen: no check, for this and later builds of the program. */
  skip?: boolean;
  /** --check-project-gen: the check again, after a skip. */
  check?: boolean;
  log: (line: string) => void;
}
export interface ProjectGenCheck { lowered: (mod: IrModule) => void; refused: (diagnostics: readonly ScrDiagnostic[]) => void }

/** The check for one build: what to call once the program is lowered, and with the refusals of a build that stopped. Null
 * when its owner skipped it. */
export async function projectGenCheck(entry: string, options: ProjectGenCheckOptions): Promise<ProjectGenCheck | null> {
  const { log } = options, packages = options.packages ?? [];
  const record = readCheckRecord(entry);
  if (options.skip) {
    const kept = await writeCheckRecord({ ...record, skipped: record.skipped ?? new Date().toISOString().slice(0, 10) });
    log(kept ? "project-gen check skipped, for later builds of this program too (--check-project-gen turns it back on)" : "project-gen check skipped for this build (there is no build cache to remember it in)");
    return null;
  }
  if (options.check && record.skipped !== undefined) { delete record.skipped; await writeCheckRecord(record); }
  if (record.skipped !== undefined) { log(`project-gen check skipped for this program since ${record.skipped} (--check-project-gen turns it back on)`); return null; }
  const shown = (path: string): string => { const r = relative(process.cwd(), path); return r === "" ? "." : r.startsWith("..") ? path : r; };
  // It ran, and over these packages: its user has seen the report.
  const ran = record.ran && existsSync(record.ran.out) && packages.every((p) => record.ran!.packages.includes(p)) ? record.ran : undefined;
  const command = `scriptw project-gen ${shown(resolve(entry))}${packages.length ? ` --compile-packages ${packages.join(",")}` : ""}${options.nativeAny === undefined ? "" : options.nativeAny ? " --native-any" : " --no-native-any"} --report`;
  let warned = false;
  const warn = (finding: string, why: string): void => {
    if (warned) return;
    warned = true;
    if (ran) {
      log(`${finding}; project-gen ran on ${ran.at} and its results are in ${shown(ran.out)}${existsSync(join(ran.out, "overlay.json")) ? ` (build with --profile ${shown(ran.out)} to use its typed copies)` : ""}`);
      return;
    }
    log(`warning: ${finding}\n  ${why}\n  Run first: ${command}\n  Or build once with --skip-project-gen to stop this check for this program.`);
  };
  return {
    lowered: (mod) => {
      const s = surveyUntyped(mod);
      if (mostlyUntyped(s)) warn(untypedText(s), "Untyped code compiles to checked dynamic values, and often runs slower than the same JavaScript does in the engine. project-gen runs the program and shows which types would help.");
    },
    refused: (diagnostics) => {
      const r = surveyRefused(diagnostics);
      if (r.roots >= CHECK_LIMITS.refusedPlaces) warn(refusedText(r), "project-gen groups them by cause, and builds and runs the rest of the program around them.");
    },
  };
}

/** One program's static half, as the dry run reports it: what the compiler refuses, the program's own errors, its
 * untyped functions and its dynamic sites (its own apart from generated code's; profile/dynamic-sites.ts). Undefined
 * counts: the rest did not build. */
export interface StaticHalf {
  name?: string;
  ok: boolean;
  refused: RefusalReport;
  errors: number;
  untyped?: UntypedSurvey;
  dynamic?: { own: number; generated: number; byFile: [string, number][] };
  /** Each of the program's own files (not a package's): its functions, the untyped ones, its own dynamic sites and the
   * refusals in it. */
  files: StaticFile[];
  lines: string[];
  recommended: boolean;
}
export interface StaticFile { file: string; functions: number; untyped: number; dynamic: number; refused: number }

/** project-gen --dry-run: the program lowered as project-gen builds it, and what the project-gen check counts in it
 * (profile/check.ts), with its dynamic sites. A linked app (profile/linked.ts): each piece with its own link options,
 * its lines prefixed with its name. No browser runs and nothing is written. */
export async function dryRunProjectGen(config: ProjectGenConfig): Promise<{ lines: string[]; recommended: boolean; pieces: StaticHalf[] }> {
  const { compile } = await import("../index.js");
  const { dynamicCensus, dynamicText, sitesByFile } = await import("./dynamic-sites.js");
  const dir = mkdtempSync(join(tmpdir(), "scriptw-dry-run-"));
  const half = async (entry: string, options: Record<string, unknown>, out: string): Promise<StaticHalf> => {
    let survey: UntypedSurvey | undefined, census: ReturnType<typeof dynamicCensus> | undefined;
    mkdirSync(out, { recursive: true });
    const r = await compile(resolve(entry), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"], projectLib: true, ...options, outDir: out, outPath: join(out, "app.wasm"), partial: true,
      objectIrSink: (mod: IrModule) => { survey = surveyUntyped(mod); census = dynamicCensus(mod); } } as never) as { ok: boolean; diagnostics?: ScrDiagnostic[] };
    const refusals = (r as { partialRefusals?: readonly ScrDiagnostic[] }).partialRefusals ?? r.diagnostics ?? [];
    const refused = surveyRefused(refusals), own = refusals.filter((d) => !forProjectGen(d));
    // Per file: the survey's functions, the census's own sites, the refusals' places.
    const rows = new Map<string, StaticFile>();
    const row = (file: string): StaticFile => { let x = rows.get(file); if (!x) rows.set(file, x = { file, functions: 0, untyped: 0, dynamic: 0, refused: 0 }); return x; };
    for (const f of survey?.byFile ?? []) Object.assign(row(f.file), { functions: f.functions, untyped: f.untyped });
    for (const [file, count] of census ? sitesByFile(census) : []) row(file).dynamic = count;
    for (const d of refusals.filter(forProjectGen)) if (d.loc?.file) row(d.loc.file).refused++;
    const files = [...rows.values()].filter((x) => packageOfPath(x.file.split("\\").join("/")) === null).sort((a, b) => (a.file < b.file ? -1 : 1));
    return {
      ok: r.ok, refused, errors: own.length, files,
      ...(survey ? { untyped: survey } : {}),
      ...(census ? { dynamic: { own: census.own, generated: census.generated, byFile: sitesByFile(census).slice(0, 40) } } : {}),
      lines: [refused.roots ? refusedText(refused) : "the compiler refuses nothing in it", ...(own.length ? [`it has ${plural(own.length, "error")} of its own, the first: ${own[0]!.message.split("\n")[0]}`] : []),
        ...(survey ? [untypedText(survey)] : ["the rest did not build, so its functions were not counted"]), ...(census ? [dynamicText(census)] : [])],
      recommended: refused.roots >= CHECK_LIMITS.refusedPlaces || (survey !== undefined && mostlyUntyped(survey)),
    };
  };
  try {
    if (config.linked) {
      const { pieceCompileOptions } = await import("./linked.js");
      const pieces: StaticHalf[] = [];
      for (const piece of config.linked.pieces) pieces.push({ name: piece.name, ...await half(piece.entry, pieceCompileOptions(config.linked, piece, join(dir, "link"), config.compile ?? {}), join(dir, "pieces", piece.name)) });
      return { lines: pieces.flatMap((p) => p.lines.map((l) => `${p.name}: ${l}`)), recommended: pieces.some((p) => p.recommended), pieces };
    }
    const one = await half(config.entry, config.compile ?? {}, dir);
    return { lines: one.lines, recommended: one.recommended, pieces: [one] };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
