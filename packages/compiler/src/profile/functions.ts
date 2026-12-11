/* Hot and cold functions (docs/profile-pipeline.md, "Hot and cold functions"): how often a run of a native program entered
 * each of its functions and turned their loops, and what the next build does with it.
 *
 * - countFunctions: the record build's pass. One counter per source function, bumped on entry and on every turn of a loop.
 * - decideFunctions: the counts of some runs as the profile's `functions`. In each run, and in each program of it (the page
 *   program, each worker), the functions that make up `HOT_SHARE` of the counts are hot, and one counted fewer than
 *   `HOT_MIN` times is not: compiled for size, it costs less than a millisecond more over the run.
 * - coldFunctions: the functions of a program the profile knows and has none hot for. They are compiled for size.
 *
 * A function is known by its file and its own text, so it keeps its decision when code around it moves. A function the
 * profile does not know compiles as without a profile. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { VOID, type IrExpr, type IrFunction, type IrModule, type IrStmt, type SrcLoc } from "../ir/ir.js";
import { transformStmtList } from "../ir/traverse.js";

export const HOT_SHARE = 0.99;
export const HOT_MIN = 1000;

/** One source function: its file relative to the project, its name, and its text's key (16 hex digits of the sha256, `#k`
 * for the k-th further function of the same text in the file). */
export interface FunctionId { file: string; fn: string; text: string }
export interface FunctionDecision extends FunctionId { hot?: true }
/** What a counted program writes when it ends: one per program in the process. */
export interface FunctionCounts { program: string; functions: FunctionId[]; counts: number[] }

/** Whether a function is compiled from the program's source: not a class helper, an initializer or the entry. */
const fromSource = (f: IrFunction): boolean => !!f.loc?.file && f.name !== "%main" && !/^%(?:dyn\.class|prototype|static|init)\./.test(f.name);
const at = (loc: SrcLoc): string => `${loc.file}\0${loc.start}:${loc.end}`;

/** The source functions of a module by place. Functions the compiler made from one source function share its entry. */
function sourceFunctions(mod: IrModule, textOf: (file: string) => string | undefined, relative: (file: string) => string): Map<string, FunctionId> {
  const places = new Map<string, IrFunction>();
  for (const f of mod.functions) if (fromSource(f) && !places.has(at(f.loc))) places.set(at(f.loc), f);
  const seen = new Map<string, number>(), out = new Map<string, FunctionId>();
  for (const [place, f] of [...places].sort(([, a], [, b]) => (a.loc.file < b.loc.file ? -1 : a.loc.file > b.loc.file ? 1 : a.loc.start - b.loc.start || b.loc.end - a.loc.end))) {
    const text = textOf(f.loc.file);
    if (text === undefined) continue;
    const key = createHash("sha256").update(text.slice(f.loc.start, f.loc.end)).digest("hex").slice(0, 16);
    const k = seen.get(`${f.loc.file}\0${key}`) ?? 0;
    seen.set(`${f.loc.file}\0${key}`, k + 1);
    out.set(place, { file: relative(f.loc.file), fn: f.sourceName ?? f.name, text: k ? `${key}#${k}` : key });
  }
  return out;
}

export function countFunctions(mod: IrModule, textOf: (file: string) => string | undefined, relative: (file: string) => string): { module: IrModule; functions: FunctionId[] } {
  const known = sourceFunctions(mod, textOf, relative), index = new Map([...known.keys()].map((place, k) => [place, k]));
  const functions = mod.functions.map((f) => {
    const k = fromSource(f) ? index.get(at(f.loc)) : undefined;
    if (k === undefined) return f;
    const bump = (loc: SrcLoc): IrStmt => ({ kind: "exprStmt", expr: { kind: "libCall", fn: "prof.enter", args: [{ kind: "numLit", value: k, type: { kind: "f64" }, loc } as IrExpr], type: VOID, loc } as IrExpr, loc });
    const body = transformStmtList(f.body, {
      expr: (e) => e,
      stmt: (s) => s.kind === "while" || s.kind === "doWhile" || s.kind === "for" || s.kind === "forOf" ? { ...s, body: [bump(s.loc), ...s.body] } : s,
    });
    return { ...f, body: [bump(f.loc), ...body] };
  });
  return { module: { ...mod, functions }, functions: [...known.values()] };
}

/** A counted program's file: per program a line of JSON (the program and its functions), then its counts. */
export function readFunctionCounts(text: string): FunctionCounts[] {
  const lines = text.split("\n"), out: FunctionCounts[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const { program, functions } = JSON.parse(lines[i]!) as Omit<FunctionCounts, "counts">;
    const counts = lines[i + 1]!.trim().split(" ").map(Number);
    if (counts.length !== functions.length) throw new Error(`a counted run of ${program} has ${counts.length} counts for ${functions.length} functions`);
    out.push({ program, functions, counts });
  }
  return out;
}

const idKey = (f: FunctionId): string => `${f.file}\0${f.text}`;

export function decideFunctions(runs: readonly FunctionCounts[], share = HOT_SHARE, least = HOT_MIN): FunctionDecision[] {
  const all = new Map<string, FunctionDecision>();
  for (const run of runs) {
    for (const f of run.functions) if (!all.has(idKey(f))) all.set(idKey(f), { file: f.file, fn: f.fn, text: f.text });
    const total = run.counts.reduce((a, b) => a + b, 0);
    let covered = 0;
    for (const i of run.counts.map((_, k) => k).sort((a, b) => run.counts[b]! - run.counts[a]! || a - b)) {
      if (covered >= share * total || run.counts[i]! < least) break;
      covered += run.counts[i]!;
      all.get(idKey(run.functions[i]!))!.hot = true;
    }
  }
  return [...all.values()].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.text < b.text ? -1 : 1));
}

/** A function the compiler wrote: a class helper, a method as a value, a namespace object. */
const helper = (f: IrFunction): boolean => !fromSource(f) && f.name !== "%main" && !f.name.startsWith("%init.");

/** The helpers that a hot function calls, itself or through other helpers: every name in their IR counts. */
function helpersOf(mod: IrModule, hot: readonly IrFunction[]): Set<string> {
  const helpers = new Map(mod.functions.filter(helper).map((f) => [f.name, f])), reached = new Set<string>(), pending = [...hot];
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      const f = helpers.get(value);
      if (f !== undefined && !reached.has(value)) { reached.add(value); pending.push(f); }
    } else if (value !== null && typeof value === "object") for (const key in value) if (key !== "loc") walk((value as Record<string, unknown>)[key]);
  };
  for (let f = pending.pop(); f !== undefined; f = pending.pop()) walk(f);
  return reached;
}

/** The IR functions to compile for size: the profile knows their source function and it is not hot. `small`: those it does
 * not know, too, and the helpers no hot function calls. */
export function coldFunctions(mod: IrModule, profile: readonly FunctionDecision[], textOf: (file: string) => string | undefined, relative: (file: string) => string, small = false): Set<string> {
  const hot = new Map(profile.map((f) => [idKey(f), f.hot === true])), known = sourceFunctions(mod, textOf, relative);
  const cold = new Set(mod.functions.filter((f) => {
    if (!fromSource(f)) return false;
    const id = known.get(at(f.loc));
    return (id === undefined ? undefined : hot.get(idKey(id))) === undefined ? small : !hot.get(idKey(id!));
  }).map((f) => f.name));
  if (small) {
    const warm = helpersOf(mod, mod.functions.filter((f) => fromSource(f) && !cold.has(f.name)));
    for (const f of mod.functions) if (helper(f) && !warm.has(f.name)) cold.add(f.name);
  }
  return cold;
}

/** Writes what some runs showed into the `functions` of <out>/profile.json (project-gen's profile, or a new one with nothing
 * else in it). `root`: the directory the functions' files are named from. */
export function writeFunctionProfile(out: string, root: string, runs: readonly FunctionCounts[]): { path: string; functions: FunctionDecision[] } {
  const path = join(out, "profile.json"), functions = decideFunctions(runs);
  const before = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown> : { schema: "scriptw-profile/2", scope: "program", sites: [], unreached: [] };
  const text = JSON.stringify({ ...before, root: relative(out, root).split(sep).join("/") || ".", functions }, null, 1) + "\n";
  mkdirSync(out, { recursive: true });
  writeFileSync(path, text);
  // project-gen reruns when an output is not as it left it: this one is, with its functions.
  const manifest = join(out, "project-gen.json");
  if (existsSync(manifest)) {
    const m = JSON.parse(readFileSync(manifest, "utf8")) as { outputs: Record<string, string> };
    if (m.outputs["profile.json"] !== undefined) writeFileSync(manifest, JSON.stringify({ ...m, outputs: { ...m.outputs, "profile.json": createHash("sha256").update(text).digest("hex") } }, null, 1) + "\n");
  }
  return { path, functions };
}
