/* project-gen's overlay (docs/profile-pipeline.md, "Migration assistant", apply "overlay"): typed copies of the program's
 * modules in the project-gen output directory, which a build given that directory (CompileOptions.profile) reads in
 * place of the sources. A copy holds the migration edits that type-checked and, from a partial build, the fences around
 * code the compiler refused; the sources stay as they are.
 *
 *   <out>/src/<path>       one copy per changed module, at its path relative to the project root
 *   <out>/overlay.json     per copy: the source's sha256 when the copy was made, and what the copy changes
 *
 * A JavaScript module can instead have a TypeScript copy (`as`: `x.mts` for `x.mjs`), which a build reads as a file of
 * that name beside the module: TypeScript and the compiler resolve `./x.mjs` to `./x.mts` first, so every import of the
 * module takes the copy and no importer changes. The program's entry, which nothing imports, builds from its copy.
 *
 * A copy is used only while its source still hashes as recorded: an edited source compiles as written, and the build
 * names it as stale. `catchesAnnotated` says the copies annotate every catch variable the program reads, so a project with
 * `useUnknownInCatchVariables: false` builds. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const OVERLAY_SCHEMA = "scriptw-overlay/1";

export interface OverlayEntry {
  /** The source, relative to the root, with `/` separators. */
  path: string;
  /** The copy, relative to the output directory. */
  copy: string;
  /** sha256 of the source the copy was made from. */
  base: string;
  edits: number;
  fences: number;
  /** A TypeScript copy of a JavaScript module: its path, relative to the root, beside the module. */
  as?: string;
}
export interface OverlayManifest { schema: typeof OVERLAY_SCHEMA; root: string; files: OverlayEntry[]; catchesAnnotated?: true }

const sha = (text: string): string => createHash("sha256").update(text).digest("hex");
const slash = (p: string): string => p.split(sep).join("/");

/** Writes the overlay for `copies` (source path → its original text and the copy's text) into `out`, replacing an
 * earlier one. Answers the copies written (absolute paths). */
export function writeOverlay(out: string, root: string, copies: Map<string, { base: string; text: string; edits: number; fences: number; as?: string }>, catchesAnnotated = false): string[] {
  rmSync(join(out, "src"), { recursive: true, force: true });
  const files: OverlayEntry[] = [], written: string[] = [];
  for (const [source, c] of [...copies].sort(([a], [b]) => a.localeCompare(b))) {
    if (c.text === c.base && !c.as) continue;
    // A source outside the root keeps its place under the copy directory: each `..` becomes `__up__`.
    const rel = slash(relative(root, c.as ?? source)).split("/").map((s) => (s === ".." ? "__up__" : s)).join("/");
    const copy = `src/${rel}`;
    mkdirSync(dirname(join(out, copy)), { recursive: true });
    writeFileSync(join(out, copy), c.text);
    files.push({ path: slash(relative(root, source)), copy, base: sha(c.base), edits: c.edits, fences: c.fences, ...(c.as ? { as: slash(relative(root, c.as)) } : {}) });
    written.push(join(out, copy));
  }
  const manifest: OverlayManifest = { schema: OVERLAY_SCHEMA, root: slash(relative(out, root)) || ".", files, ...(catchesAnnotated ? { catchesAnnotated } : {}) };
  if (files.length || catchesAnnotated) writeFileSync(join(out, "overlay.json"), JSON.stringify(manifest, null, 1) + "\n");
  else rmSync(join(out, "overlay.json"), { force: true });
  return written;
}

/** The overlay in a project-gen output directory, as a source rewrite: a source whose text still hashes as its copy's
 * base reads as the copy. Null when the directory has no overlay. `used` and `stale` fill in as the build reads files. */
export function readOverlay(profileDir: string): { rewrite: (path: string, text: string) => string | undefined; virtual: Map<string, string>; copyOf: Map<string, string>; used: Set<string>; stale: Set<string>; fences: number; catchesAnnotated: boolean } | null {
  const out = resolve(profileDir);
  const at = join(out, "overlay.json");
  if (!existsSync(at)) return null;
  const m = JSON.parse(readFileSync(at, "utf8")) as OverlayManifest;
  if (m.schema !== OVERLAY_SCHEMA) throw new Error(`${at} has schema ${JSON.stringify(m.schema)}, expected ${OVERLAY_SCHEMA}`);
  const root = isAbsolute(m.root) ? m.root : resolve(out, m.root);
  const bySource = new Map(m.files.filter((f) => !f.as).map((f) => [resolve(root, f.path), f]));
  const used = new Set<string>(), stale = new Set<string>();
  // TypeScript copies: files beside their modules while each module is unchanged (frontend/input-tracker.ts).
  const virtual = new Map<string, string>(), copyOf = new Map<string, string>();
  for (const f of m.files) {
    if (!f.as) continue;
    const source = resolve(root, f.path);
    let text: string | null = null;
    try { text = readFileSync(source, "utf8"); } catch { text = null; }
    if (text !== null && sha(text) === f.base) { virtual.set(resolve(root, f.as), readFileSync(join(out, f.copy), "utf8")); copyOf.set(source, resolve(root, f.as)); used.add(source); }
    else stale.add(source);
  }
  const seen = new Map<string, string | undefined>();
  const rewrite = (path: string, text: string): string | undefined => {
    const file = resolve(path);
    if (seen.has(file)) return seen.get(file);
    const f = bySource.get(file);
    let answer: string | undefined;
    if (f) {
      if (sha(text) === f.base) { answer = readFileSync(join(out, f.copy), "utf8"); used.add(file); }
      else stale.add(file);
    }
    seen.set(file, answer);
    return answer;
  };
  return { rewrite, virtual, copyOf, used, stale, fences: m.files.reduce((a, f) => a + f.fences, 0), catchesAnnotated: m.catchesAnnotated === true };
}
