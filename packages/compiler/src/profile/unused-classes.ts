/* Classes of the packages compiled in that a run never used: a renderer's fallback for another graphics API, a parser
 * for a format the program does not read. project-gen lists them, largest first, as entries an intrinsics manifest can
 * take under `leaveOut` (docs/intrinsics.md). It is a list to choose from: a run shows what ran, not what can run. */
import { SyntaxKind } from "../frontend/ts7/enums.js";
import { parseSourceFile } from "../frontend/ts7/source-parser-node.js";

interface AnyNode { readonly kind: number; readonly end: number; getStart(): number; getText(): string; readonly [field: string]: any }
/** A function the build compiled, by its place in the file, and whether the run entered it. */
export interface RanFunction { start: number; reached: boolean }
export interface UnusedClass { class: string; bytes: number }

/** Below this much source a class is not worth a manifest entry. */
const LEAST = 4096;

/** The top-level classes of a JavaScript file the run neither made nor called, by source size. A class counts only with
 * a constructor of its own among the functions: without one, nothing shows that no instance was made. */
export function unusedClasses(file: string, text: string, functions: readonly RanFunction[]): UnusedClass[] {
  const out: UnusedClass[] = [];
  for (const n of (parseSourceFile(file, text, /\.jsx$/.test(file) ? "jsx" : "js") as unknown as { statements: { nodes: AnyNode[] } }).statements.nodes) {
    if (n.kind !== SyntaxKind.ClassDeclaration || !n["name"]) continue;
    const start = n.getStart(), bytes = n.end - start;
    if (bytes < LEAST) continue;
    const own = (n["members"]["nodes"] as AnyNode[]).find((m) => m.kind === SyntaxKind.Constructor && m["body"]);
    const inside = functions.filter((f) => f.start >= start && f.start < n.end);
    if (!own || inside.some((f) => f.reached) || !inside.some((f) => f.start >= own.getStart() && f.start < own.end)) continue;
    out.push({ class: n["name"].getText(), bytes });
  }
  return out.sort((a, b) => b.bytes - a.bytes || (a.class < b.class ? -1 : 1));
}
