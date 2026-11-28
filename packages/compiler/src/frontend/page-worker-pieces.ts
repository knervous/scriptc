/* Page-style worker modules of a native page program (`--browser`, LLVM lane): the modules a dedicated Worker runs,
 * which the executable builder compiles as worker pieces (index.ts buildWorkerPieces) for the host's workers.rs to
 * start, each on a thread of its own in a runtime instance of its own.
 *
 * A module is a worker module when the program names it the two ways a page does:
 * - `new Worker(new URL("./w.ts", import.meta.url), ...)`, the page's own Worker constructor (a file that imports
 *   `node:worker_threads` is not a page program's, and is left alone);
 * - a Vite-style `import W from "./w.ts?worker"`, whose default export is that worker's constructor.
 *
 * The scan is textual over the program's relative module graph (static imports, re-exports and literal import()
 * calls): it runs before the compile, and a module it names that the program never constructs costs only a piece
 * the host never starts. The names follow the host's piece_name: worker_<file stem>, every other character `_`. */
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { resolveRelativeModule } from "./resolve.js";

export interface PageWorkerPiece {
  /** The worker module's source file. */
  source: string;
  /** The piece's name, as the host looks it up (workers.rs piece_name). */
  name: string;
  /** The piece's entry symbol (CompileBaseOptions.nativeEntry). */
  entry: string;
}

/** The host's piece name for a module file (workers.rs piece_name). */
export function pageWorkerPieceName(file: string): string {
  const name = basename(file);
  const stem = [".ts", ".tsx", ".mts", ".js", ".mjs"].reduce((s, ext) => (s.endsWith(ext) ? s.slice(0, -ext.length) : s), name);
  return `worker_${stem.replace(/[^A-Za-z0-9]/g, "_")}`;
}

/** Comments out of the way of the scan, strings kept. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
}

const RELATIVE_IMPORT = /\b(?:import|export)\s+(?:[^"'`;]*?\s+from\s+)?["'](\.{1,2}\/[^"']+)["']|\bimport\s*\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g;
const NEW_WORKER = /\bnew\s+Worker\s*\(\s*new\s+URL\s*\(\s*["'](\.{1,2}\/[^"']+)["']\s*,\s*import\.meta\.url\s*\)/g;
const WORKER_IMPORT = /\bimport\s+[A-Za-z_$][\w$]*\s+from\s+["'](\.{1,2}\/[^"']+)\?worker["']/g;

/** The worker modules the program reaching from `entryPath` constructs, in first-seen order. */
export function pageWorkerPieces(entryPath: string): PageWorkerPiece[] {
  const seen = new Set<string>();
  const found = new Map<string, PageWorkerPiece>();
  const queue = [resolve(entryPath)];
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    let text: string;
    try {
      text = stripComments(readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    if (/["']node:worker_threads["']|["']worker_threads["']/.test(text)) continue;
    const add = (spec: string): void => {
      const target = resolveRelativeModule(file, spec);
      if (target === null || found.has(target) || target === resolve(entryPath)) return;
      found.set(target, { source: target, name: pageWorkerPieceName(target), entry: `${pageWorkerPieceName(target)}_main` });
    };
    for (const m of text.matchAll(NEW_WORKER)) add(m[1]!);
    for (const m of text.matchAll(WORKER_IMPORT)) add(m[1]!);
    for (const m of text.matchAll(RELATIVE_IMPORT)) {
      const spec = m[1] ?? m[2];
      if (spec === undefined || spec.endsWith("?worker") || spec.includes("?")) continue;
      const target = resolveRelativeModule(file, spec);
      if (target !== null && !target.endsWith(".d.ts")) queue.push(target);
    }
  }
  // Two modules with one file stem would share a piece name: the host could start only one of them.
  const names = new Map<string, string>();
  for (const piece of found.values()) {
    const other = names.get(piece.name);
    if (other !== undefined) {
      throw new Error(`the worker modules ${other} and ${piece.source} have the same file name; the host finds a worker by its file name`);
    }
    names.set(piece.name, piece.source);
  }
  return [...found.values()];
}
