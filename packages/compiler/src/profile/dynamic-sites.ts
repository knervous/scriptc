/* The dynamic sites of a lowered program: expressions whose value is a dynamic value, the `dyn.*` and `js.*` runtime
 * calls, and the conversions across the typed/dynamic boundary. Fewer of them is what typing a program is for, and what
 * project-gen, its migration assistant and `migrate --measure` count.
 *
 * Only some of them are the program's: the compiler generates code of its own (the dispatchers by property name and
 * class, the generator protocol's, interned helpers such as a spread's), and every count keeps that code apart. A site
 * is the program's own when it has a place in a source file and sits in code the program wrote: a function of its own
 * (ir/profile-record.ts authoredNames) or a module's top-level code (its `%init.<n>`). Generated code is located at the
 * entry file's start (a 0-0 span), or copies the span of the first place that needed it, so neither its file nor its
 * span says it is generated: the function it sits in does. */
import type { IrExpr, IrFunction, IrModule, SrcLoc } from "../ir/ir.js";
import { authoredNames } from "../ir/profile-record.js";
import { everyStmtList } from "../ir/traverse.js";

/** Whether an expression is a dynamic site. */
export function isDynamicSite(e: IrExpr): boolean {
  const t = (e as { type?: { kind?: string } }).type?.kind;
  const fn = (e as { fn?: unknown }).fn;
  return t === "dyn" || e.kind === "dynFrom" || e.kind === "dynCheck" || e.kind === "jsMarshal" || (e.kind === "libCall" && typeof fn === "string" && /^(dyn|js)\./.test(fn));
}

/** Whether a location is a place in a source file: not the 0-0 span generated code is given, nor a builtin's. */
export function programSite(loc: { file?: string; start?: number; end?: number } | undefined): boolean {
  return loc !== undefined && !!loc.file && loc.file !== "<builtin>" && !(loc.start === 0 && loc.end === 0);
}

/** A module's top-level code: its per-file initializer. */
const moduleBody = (f: IrFunction): boolean => /^%init\.\d+$/.test(f.name);

export interface DynamicCensus {
  /** The program's own sites, and where each is (the expression's file and start). */
  own: number;
  at: { file: string; start: number }[];
  /** The sites in code the compiler generated. */
  generated: number;
}

/** Counts a lowered program's dynamic sites, its own apart from the compiler's generated code. */
export function dynamicCensus(mod: IrModule): DynamicCensus {
  const nameOf = authoredNames(mod), at: { file: string; start: number }[] = [];
  let generated = 0;
  for (const f of mod.functions) {
    const written = nameOf(f) !== undefined || moduleBody(f);
    everyStmtList(f.body, {
      expr: (e) => {
        if (!isDynamicSite(e)) return true;
        const loc = (e as { loc?: SrcLoc }).loc;
        if (written && programSite(loc)) at.push({ file: loc!.file, start: loc!.start });
        else generated++;
        return true;
      },
      stmt: () => true,
    });
  }
  return { own: at.length, at, generated };
}

/** The program's own sites by file, the most first. */
export function sitesByFile(census: Pick<DynamicCensus, "at">, name: (file: string) => string = (f) => f): [string, number][] {
  const by = new Map<string, number>();
  for (const { file } of census.at) by.set(name(file), (by.get(name(file)) ?? 0) + 1);
  return [...by].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

const n = (x: number): string => x.toLocaleString("en-US");
export const dynamicText = (c: Pick<DynamicCensus, "own" | "generated">): string =>
  `${n(c.own)} dynamic site${c.own === 1 ? "" : "s"} in its own code (and ${n(c.generated)} in code the compiler generates)`;
