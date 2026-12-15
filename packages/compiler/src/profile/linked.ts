/* project-gen's linked mode: a page app that ships as several linked WasmGC pieces (docs/linking.md), each compiled
 * from its own entry with a link namespace, over one shared memory and one allocator, each importing what the others
 * export and what a core module supplies.
 *
 * The config names what the app's own build gives each piece's compile: the shared FFI manifest (the core's functions),
 * the memory, the allocator and the FFI module, and per piece its entry, its exports and its link manifests (an FFI
 * manifest's `functions` with the link's `imports` for them, each naming another piece's prefixed export). project-gen
 * compiles every piece with those options: the dry run reports each piece's static half (refusals, untyped functions,
 * dynamic sites), and a run builds every piece's record build and starts them together on its page (linked-page.ts).
 *
 * A module compiled into two pieces has its sites in both pieces' tables: `mergeSites` folds them into one site with
 * both pieces' counts, so the profile names each place once. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { CLASS_SLOT, SITE_SLOTS, type ProfileSiteInfo } from "../ir/profile-record.js";
import type { ProfileDump } from "./explore-page.js";

export interface LinkedPiece {
  /** The piece's name: its link namespace, the prefix of its exports (`<name>.<export>`) and of its host module. */
  name: string;
  /** Its entry, the program the piece compiles from. */
  entry: string;
  /** The functions of its entry module it exports, for the other pieces and the page. */
  exports?: string[];
  /** Of those, the ones the page calls through WebAssembly.promising (docs/linking.md). */
  promising?: string[];
  /** Its link manifests: FFI manifests whose `functions` the piece declares and imports, with `imports` saying where
   * each comes from (`{ "add": { "module": "other", "name": "other.add" } }`). */
  manifests?: string[];
  /** Compile options of this piece alone (its `conditions` are added to the run's). */
  compile?: Record<string, unknown>;
  /** An export the page calls once per animation frame, with the frame's time, once every piece's main has run. */
  frame?: string;
}

export interface LinkedConfig {
  pieces: LinkedPiece[];
  /** The FFI manifest every piece shares: the functions the core module supplies. */
  ffi?: string;
  /** The import module the FFI functions come from (the core's), unless a piece's link manifest says otherwise. */
  ffiModule?: string;
  memory?: { module: string; name: string; shared?: boolean };
  allocator?: { module: string; alloc: string; free: string };
  /** The core module, when it is one the page can start by itself: a wasm file instantiated first, its exports the
   * `ffiModule` import module. Its own imports the page cannot supply answer 0 (the run's report lists them), and
   * `init` (default `_initialize`, when exported) runs once. Without it the page supplies the memory (shared, sized by
   * the pieces' imports), a plain allocator, and every FFI function as one that answers 0. */
  core?: { wasm: string; init?: string };
}

/** A link manifest: FFI functions, and where the link imports them from. */
interface LinkManifest { ffi_format?: number; functions?: { name: string }[]; imports?: Record<string, string | { module: string; name: string }>; [k: string]: unknown }

const NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const readJson = (file: string, what: string): LinkManifest => {
  try { return JSON.parse(readFileSync(file, "utf8")) as LinkManifest; } catch (e) { throw new Error(`project-gen: linked: cannot read ${what} ${file}: ${(e as Error).message}`); }
};

/** The config with its paths absolute (from `base`), checked: piece names usable as link namespaces and distinct,
 * entries and manifests that exist, exports and frames named. Throws with every problem found. */
export function resolveLinked(linked: LinkedConfig, base: string): LinkedConfig {
  const problems: string[] = [];
  const at = (p: string): string => (isAbsolute(p) ? p : resolve(base, p));
  if (!Array.isArray(linked?.pieces) || linked.pieces.length === 0) throw new Error("project-gen: linked: \"pieces\" names no piece");
  const names = new Set<string>();
  const pieces = linked.pieces.map((p) => {
    if (typeof p.name !== "string" || !NAME.test(p.name)) problems.push(`a piece's name must be a link namespace (letters, digits, _ and -, not first): ${JSON.stringify(p.name)}`);
    else if (names.has(p.name)) problems.push(`two pieces are named ${p.name}`);
    names.add(p.name);
    const entry = typeof p.entry === "string" ? at(p.entry) : "";
    if (!entry || !existsSync(entry)) problems.push(`piece ${p.name}: its entry ${p.entry ?? "(none)"} does not exist`);
    const manifests = (p.manifests ?? []).map(at);
    for (const m of manifests) if (!existsSync(m)) problems.push(`piece ${p.name}: its link manifest ${m} does not exist`);
    if (p.frame !== undefined && !(p.exports ?? []).includes(p.frame)) problems.push(`piece ${p.name}: its frame ${p.frame} is not one of its exports`);
    for (const x of p.promising ?? []) if (!(p.exports ?? []).includes(x)) problems.push(`piece ${p.name}: promising ${x} is not one of its exports`);
    return { ...p, entry, ...(p.manifests ? { manifests } : {}) };
  });
  const ffi = linked.ffi === undefined ? undefined : at(linked.ffi);
  if (ffi !== undefined && !existsSync(ffi)) problems.push(`the shared FFI manifest ${ffi} does not exist`);
  const core = linked.core === undefined ? undefined : { ...linked.core, wasm: at(linked.core.wasm) };
  if (core && !existsSync(core.wasm)) problems.push(`the core module ${core.wasm} does not exist`);
  if (linked.allocator && !linked.memory) problems.push("an allocator needs the memory it owns (\"memory\")");
  if (problems.length) throw new Error(`project-gen: linked:\n  ${problems.join("\n  ")}`);
  return { ...linked, pieces, ...(ffi ? { ffi } : {}), ...(core ? { core } : {}) };
}

/** The directory the pieces' entries share: a linked run's root when the config names none. */
export function commonRoot(files: readonly string[]): string {
  const parts = files.map((f) => dirname(resolve(f)).split(sep));
  const first = parts[0] ?? [];
  let n = 0;
  while (n < first.length && parts.every((p) => p[n] === first[n])) n++;
  return first.slice(0, n).join(sep) || sep;
}

/** A piece's compile options as the app's build gives them: the shared FFI manifest plus its link manifests' functions
 * (written into `dir`, as `<name>.ffi.json`), and its link contract. A function two manifests declare is refused, as a
 * link would refuse it. */
export function pieceCompileOptions(linked: LinkedConfig, piece: LinkedPiece, dir: string, base: Record<string, unknown> = {}): Record<string, unknown> {
  const shared: LinkManifest = linked.ffi ? readJson(linked.ffi, "the shared FFI manifest") : { ffi_format: 6, functions: [] };
  const functions = [...(shared.functions ?? [])], imports: Record<string, string | { module: string; name: string }> = { ...(shared.imports ?? {}) };
  const seen = new Map(functions.map((f) => [f.name, linked.ffi ?? "the shared FFI manifest"]));
  for (const file of piece.manifests ?? []) {
    const m = readJson(file, `piece ${piece.name}'s link manifest`);
    for (const f of m.functions ?? []) {
      const earlier = seen.get(f.name);
      if (earlier !== undefined) throw new Error(`project-gen: linked: piece ${piece.name}: ${f.name} is declared by both ${earlier} and ${file}`);
      seen.set(f.name, file);
      functions.push(f);
    }
    Object.assign(imports, m.imports ?? {});
  }
  // The shared manifest's other fields (its format, its native libraries) as they are; the link's imports go to the contract.
  const rest = Object.fromEntries(Object.entries(shared).filter(([k]) => k !== "imports" && k !== "functions"));
  const ffiProfilePath = join(dir, `${piece.name}.ffi.json`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(ffiProfilePath, JSON.stringify({ ffi_format: 6, ...rest, functions }, null, 1) + "\n");
  const conditions = [...new Set(["wasmgc", ...((base["conditions"] as string[] | undefined) ?? []), ...((piece.compile?.["conditions"] as string[] | undefined) ?? [])])];
  return {
    ...base, ...piece.compile, conditions, ffiProfilePath,
    wasmLink: {
      namespace: piece.name,
      ...(piece.exports?.length ? { exports: [...piece.exports] } : {}),
      ...(piece.promising?.length ? { promising: [...piece.promising] } : {}),
      ...(linked.ffiModule ? { ffiModule: linked.ffiModule } : {}),
      ...(Object.keys(imports).length ? { imports } : {}),
      ...(linked.memory ? { memory: linked.memory } : {}),
      ...(linked.allocator ? { allocator: linked.allocator } : {}),
    },
  };
}

/** A site's place, whichever piece's table it is in. */
const siteKey = (s: ProfileSiteInfo): string => JSON.stringify([s.kind, s.file, s.start, s.end, s.index ?? null, s.param ?? null, s.op ?? null, s.side ?? null]);

/** The pieces' site tables, concatenated in piece order, with a dump in the same order, folded so each place is one
 * site: the counts of a site two pieces recorded are added, and its classes are the two most seen among both pieces'
 * (the rest counted as outside them). */
export function mergeSites(sites: readonly ProfileSiteInfo[], dump: ProfileDump): { sites: ProfileSiteInfo[]; dump: ProfileDump } {
  const first = new Map<string, number>(), groups: number[][] = [];
  sites.forEach((s, k) => {
    const key = siteKey(s), at = first.get(key);
    if (at === undefined) { first.set(key, groups.length); groups.push([k]); } else groups[at]!.push(k);
  });
  if (groups.length === sites.length) return { sites: [...sites], dump };
  const keys: string[] = [], keyIndex = new Map<string, number>();
  const classNumber = (key: string): number => { let c = keyIndex.get(key); if (c === undefined) { keys.push(key); keyIndex.set(key, c = keys.length); } return c; };
  const data: number[] = [], cls: number[] = [];
  for (const group of groups) {
    const base = data.length;
    for (let j = 0; j < CLASS_SLOT; j++) data.push(group.reduce((a, k) => a + (dump.data[k * SITE_SLOTS + j] ?? 0), 0));
    // Each recorded class's count, by its key, and what fell outside the recorded two.
    const counts = new Map<string, number>();
    let outside = 0;
    for (const k of group) {
      for (const slot of [0, 1]) {
        const n = dump.data[k * SITE_SLOTS + CLASS_SLOT + slot] ?? 0, c = dump.cls?.[k * 2 + slot] ?? 0, key = c > 0 ? dump.keys?.[c - 1] : undefined;
        if (n === 0) continue;
        if (key === undefined) outside += n; else counts.set(key, (counts.get(key) ?? 0) + n);
      }
      outside += dump.data[k * SITE_SLOTS + CLASS_SLOT + 2] ?? 0;
    }
    const ranked = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    for (const [, n] of ranked.slice(2)) outside += n;
    const [a, b] = ranked;
    data.push(a?.[1] ?? 0, b?.[1] ?? 0, outside);
    for (let j = data.length - base; j < SITE_SLOTS; j++) data.push(0);
    cls.push(a ? classNumber(a[0]) : 0, b ? classNumber(b[0]) : 0);
  }
  return { sites: groups.map((g) => sites[g[0]!]!), dump: { sites: groups.length, data, cls, keys } };
}
