/* Page-style worker modules of a native page program (`--browser`, LLVM lane): the modules a dedicated Worker runs,
 * which the executable builder compiles as worker pieces (index.ts buildWorkerPieces) for the host's workers.rs to
 * start, each on a thread of its own in a runtime instance of its own.
 *
 * A module is a worker module when the program names it the two ways a page does:
 * - `new Worker(new URL("./w.ts", import.meta.url), ...)`, the page's own Worker constructor (a file that imports
 *   `node:worker_threads` is not a page program's, and is left alone);
 * - a Vite-style `import W from "./w.ts?worker"`, whose default export is that worker's constructor.
 *
 * The scan is textual over the program's own module graph (static imports, re-exports and literal import() calls,
 * by relative specifiers and by the ones the entry's tsconfig `paths` map, such as `@app/lib/store`): it runs before
 * the compile, and a module it names that the program never constructs costs only a piece the host never starts.
 * Packages are not scanned. The names follow the host's piece_name: worker_<file stem>, every other character `_`. */
import { readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { configPathsMap } from "./program.js";
import { resolveRelativeModule } from "./resolve.js";
import * as ts from "./ts7/adapter.js";

export interface PageWorkerPiece {
  /** The worker module's source file. */
  source: string;
  /** The piece's name, as the host looks it up (workers.rs piece_name). */
  name: string;
  /** The piece's entry symbol (CompileBaseOptions.nativeEntry). */
  entry: string;
  /** Where the program first asks for it. */
  asked: { file: string; line: number };
}

/** The host's piece name for a module file (workers.rs piece_name). */
export function pageWorkerPieceName(file: string): string {
  const name = basename(file);
  const stem = [".ts", ".tsx", ".mts", ".js", ".mjs"].reduce((s, ext) => (s.endsWith(ext) ? s.slice(0, -ext.length) : s), name);
  return `worker_${stem.replace(/[^A-Za-z0-9]/g, "_")}`;
}

/** Comments out of the way of the scan, strings and lines kept. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, (comment) => ` ${comment.replace(/[^\n]+/g, "")}`).replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
}

const MODULE_IMPORT = /\b(?:import|export)\s+(?:[^"'`;]*?\s+from\s+)?["']([^"'\s]+)["']|\bimport\s*\(\s*["']([^"'\s]+)["']\s*\)/g;
const NEW_WORKER = /\bnew\s+Worker\s*\(\s*new\s+URL\s*\(\s*["']((?![a-z][a-z0-9+.-]*:|\/)[^"']+)["']\s*,\s*import\.meta\.url\s*\)/g;
const WORKER_IMPORT = /\bimport\s+[A-Za-z_$][\w$]*\s+from\s+["']([^"'\s]+)\?worker["']/g;

/** The module a specifier names in the program's own sources: a relative one from its file, or one the `paths` map
 * names (TypeScript's rule: the matching pattern with the longest prefix, then its targets in order). Null for a
 * package, a declaration file, or a file it cannot find. */
export function programModule(file: string, spec: string, paths: Record<string, string[]> | null): string | null {
  const own = (target: string | null): string | null => (target === null || target.endsWith(".d.ts") || /[\\/]node_modules[\\/]/.test(target) ? null : target);
  if (spec.startsWith("./") || spec.startsWith("../")) return own(resolveRelativeModule(file, spec));
  if (paths === null) return null;
  let best: { prefix: string; star: string; targets: string[] } | null = null;
  for (const [pattern, targets] of Object.entries(paths)) {
    const at = pattern.indexOf("*");
    const prefix = at < 0 ? pattern : pattern.slice(0, at), suffix = at < 0 ? "" : pattern.slice(at + 1);
    const hit = at < 0 ? spec === pattern : spec.length >= prefix.length + suffix.length && spec.startsWith(prefix) && spec.endsWith(suffix);
    if (hit && (best === null || prefix.length > best.prefix.length)) best = { prefix, star: at < 0 ? "" : spec.slice(prefix.length, spec.length - suffix.length), targets };
  }
  if (best === null) return null;
  const { star, targets } = best;
  for (const target of targets) {
    const found = own(resolveRelativeModule(file, target.replace("*", star)));
    if (found !== null) return found;
  }
  return null;
}

/** The tsconfig a page program takes (the nearest its entry), which its worker modules compile under too. */
export function pageProgramConfig(entryPath: string): string | undefined {
  return ts.findConfigFile(dirname(resolve(entryPath)), ts.sys.fileExists);
}

const THREADS_IMPORT = /["']node:worker_threads["']|["']worker_threads["']/;

/** Every module of the program's own that `entryPath` reaches, with its text, comments out. `pages`: not the ones that
 * import `node:worker_threads`, nor what only they reach. */
function* ownModules(entryPath: string, paths: Record<string, string[]> | null, pages: boolean): Generator<{ file: string; text: string }> {
  const seen = new Set<string>();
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
    if (pages && THREADS_IMPORT.test(text)) continue;
    yield { file, text };
    for (const m of text.matchAll(MODULE_IMPORT)) {
      const spec = m[1] ?? m[2];
      if (spec === undefined || spec.includes("?")) continue;
      const target = programModule(file, spec, paths);
      if (target !== null) queue.push(target);
    }
  }
}

/** Whether a worker's file is an ES module (an import or export statement, or import.meta): a classic script's
 * top-level names are global, so it can't share a program with another worker. */
export function pageWorkerIsModule(file: string): boolean {
  let text: string;
  try {
    text = stripComments(readFileSync(file, "utf8"));
  } catch {
    return false;
  }
  return /^[ \t]*(?:import(?:\s+[\w{*]|\s*[{*"'`])|export\s)|\bimport\.meta\b/m.test(text);
}

/** The least pageWorkersShare at which a page program's module workers compile as one program unless the build says
 * otherwise (CompileBaseOptions.pageWorkersTogether). Measured: a code editor's two workers repeat 47% (one program:
 * 3.3 MB smaller, built in less time), another editor's 42% (5.6 MB smaller); four app workers repeat 1.3% (one program:
 * 0.8% smaller, a fifth longer to build and 1 GB more memory). */
export const PAGE_WORKERS_TOGETHER_MIN_SHARE = 0.2;

/** How much of the workers' own code repeats across their module graphs: the characters (comments out) of each module
 * more than one worker reaches, once per worker after the first, over those of all the graphs. The scan is
 * pageWorkerPieces' (packages are not followed), under the page program's config (`config`, its `paths`). The most
 * it can be is (n - 1) / n for n workers; 0 for none. */
export function pageWorkersShare(workers: readonly string[], config: string | undefined): number {
  const paths = config ? configPathsMap(config) : null;
  const reached = new Map<string, { chars: number; workers: number }>();
  let total = 0;
  for (const worker of workers) {
    for (const { file, text } of ownModules(worker, paths, true)) {
      const module = reached.get(file) ?? { chars: text.length, workers: 0 };
      module.workers++;
      reached.set(file, module);
      total += text.length;
    }
  }
  let repeated = 0;
  for (const module of reached.values()) repeated += module.chars * (module.workers - 1);
  return total === 0 ? 0 : repeated / total;
}

/** Whether an Electron main process may give its pages Node (`nodeIntegration` with anything but a plain false). */
export function givesPagesNode(mainPath: string): boolean {
  const config = pageProgramConfig(mainPath);
  for (const { text } of ownModules(mainPath, config ? configPathsMap(config) : null, false)) if (/\bnodeIntegration\w*\b(?!["']?\s*:\s*false\b)/.test(text)) return true;
  return false;
}

/** The worker modules the program reaching from `entryPath` constructs, in first-seen order. */
export function pageWorkerPieces(entryPath: string): PageWorkerPiece[] {
  const config = pageProgramConfig(entryPath);
  const paths = config ? configPathsMap(config) : null;
  const found = new Map<string, PageWorkerPiece>();
  for (const { file, text } of ownModules(entryPath, paths, true)) {
    // A URL has no need of a `./` to name the file beside the module; an import does.
    const add = (m: RegExpMatchArray, url = false): void => {
      const target = programModule(file, url && !m[1]!.startsWith(".") ? `./${m[1]}` : m[1]!, paths);
      if (target === null || found.has(target) || target === resolve(entryPath)) return;
      found.set(target, { source: target, name: pageWorkerPieceName(target), entry: `${pageWorkerPieceName(target)}_main`,
        asked: { file, line: text.slice(0, m.index).split("\n").length } });
    };
    for (const m of text.matchAll(NEW_WORKER)) add(m, true);
    for (const m of text.matchAll(WORKER_IMPORT)) add(m);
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
