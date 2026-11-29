/* threads=shared builds (docs/capabilities.md §4.3, §4.4): a module every worker instantiates on one shared memory.
 *
 * A build asking for `threads=shared` without its own link contract gets the default one: the module imports its
 * memory as a shared `env.memory`, and the entry's exported functions become its link exports, the calls a host makes
 * on each worker's instance (scalars by value, byte arrays as (address, length) in the shared memory). The host loader
 * (thread-pool.ts) supplies the memory and starts the workers. Node only: it reads the entry with the source parser. */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type ts from "typescript5";
import type { CapabilityRequest } from "./capabilities.js";

const require = createRequire(import.meta.url);
let tsModule: typeof ts | undefined;
const typescript = (): typeof ts => tsModule ??= require("typescript5") as typeof ts;

/** The memory a default threads=shared build imports. */
export const THREAD_MEMORY = Object.freeze({ module: "env", name: "memory", shared: true as const });

/** The threads mode a capabilities option asks for, when it names one (the last `threads=` entry wins, as in
 * parseCapabilities). */
export function requestedThreads(capabilities: string | CapabilityRequest | undefined): "off" | "shared" | "auto" | undefined {
  if (capabilities === undefined) return undefined;
  if (typeof capabilities === "object") return capabilities.threads;
  let mode: "off" | "shared" | "auto" | undefined;
  for (const raw of capabilities.split(",")) {
    const m = /^\s*threads=(off|shared|auto)\s*$/.exec(raw);
    if (m) mode = m[1] as "off" | "shared" | "auto";
  }
  return mode;
}

/** The entry's exported plain functions, in source order: `export function name(...)` declarations that are neither
 * async nor generators, and `export { name }` of such a declaration. `main` is the module's own entry export and is
 * left out. */
export function entryFunctionExports(entryPath: string): string[] {
  const t = typescript();
  const source = t.createSourceFile(entryPath, readFileSync(entryPath, "utf8"), t.ScriptTarget.Latest, false);
  const plain = new Map<string, boolean>();
  const exported: string[] = [];
  const isPlain = (f: ts.FunctionDeclaration) => !f.asteriskToken && !(f.modifiers ?? []).some(m => m.kind === t.SyntaxKind.AsyncKeyword) && f.body !== undefined;
  for (const s of source.statements) {
    if (!t.isFunctionDeclaration(s) || !s.name) continue;
    plain.set(s.name.text, isPlain(s));
    const mods = s.modifiers ?? [];
    if (mods.some(m => m.kind === t.SyntaxKind.ExportKeyword) && !mods.some(m => m.kind === t.SyntaxKind.DefaultKeyword) && isPlain(s)) exported.push(s.name.text);
  }
  for (const s of source.statements) {
    if (!t.isExportDeclaration(s) || s.moduleSpecifier || s.isTypeOnly || !s.exportClause || !t.isNamedExports(s.exportClause)) continue;
    for (const e of s.exportClause.elements) {
      const local = (e.propertyName ?? e.name).text;
      if (!e.isTypeOnly && local === e.name.text && plain.get(local) === true) exported.push(local);
    }
  }
  return [...new Set(exported)].filter(n => n !== "main");
}
