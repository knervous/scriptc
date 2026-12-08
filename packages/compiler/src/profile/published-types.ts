/* Published types for the packages a program compiles in (project-gen's `types` step): a package's own declarations, its
 * installed @types package, or the @types package npm has for it.
 *
 * - Only a package without declarations of its own or an installed twin is looked up, by name, on registry.npmjs.org.
 *   A package that says it is private, or that is published to another registry, is never asked about.
 * - The version is the newest one for the installed major and minor, else the newest before it of the same major. A
 *   deprecated version (npm's stub for a package that now ships its own types) is no match.
 * - The download goes to the build cache, checked against npm's hash. Only declaration files and the package.json are
 *   unpacked. Nothing is written into node_modules, and nothing from the package runs.
 * - Without a network the step finds less, says so, and the run goes on. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { buildCacheRoot, prepareBuildCacheRoot } from "../backend/build-cache.js";

export interface PublishedTypes {
  package: string;
  version: string;
  from: "package" | "installed" | "npm" | "none";
  /** The directory of the declarations (none for "none"). */
  dir?: string;
  /** The @types package, with its version. */
  types?: string;
  why?: string;
}
export interface PublishedTypesOptions {
  /** "npm" (the default) asks the registry for what is not installed; "installed" stays on this machine. */
  lookup?: "npm" | "installed";
  log?: (line: string) => void;
  fetch?: typeof fetch;
  cache?: string | null;
}

const REGISTRY = "https://registry.npmjs.org";
interface Manifest { version?: string; private?: boolean; types?: unknown; typings?: unknown; exports?: unknown; publishConfig?: { registry?: string } }
const manifestOf = (dir: string): Manifest | null => { try { return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Manifest; } catch { return null; } };
/** `@scope/name` is `scope__name` under @types. */
export const typesName = (name: string): string => `@types/${name.startsWith("@") ? name.slice(1).replace("/", "__") : name}`;

function up(from: string, name: string): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    const at = join(dir, "node_modules", name);
    if (existsSync(join(at, "package.json"))) return at;
    if (dirname(dir) === dir) return null;
  }
}

const numbers = (v: string): number[] | null => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
const order = (a: number[], b: number[]): number => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;

/** The version of an @types package for an installed version. Its patch number is its own. */
export function matchingTypes(installed: string, published: readonly string[]): string | null {
  const want = numbers(installed.replace(/[-+].*$/, ""));
  if (!want) return null;
  const fits = published.flatMap((v) => { const n = numbers(v); return n && n[0] === want[0] && n[1]! <= want[1]! ? [{ v, n }] : []; });
  return fits.sort((a, b) => order(b.n, a.n))[0]?.v ?? null;
}

/** The declaration files and package.json of an npm tarball, by path in the package. */
export function declarationsIn(tarball: Uint8Array): Map<string, Uint8Array> {
  const tar = gunzipSync(tarball), files = new Map<string, Uint8Array>();
  const text = (at: number, size: number): string => { const s = tar.subarray(at, at + size), end = s.indexOf(0); return s.subarray(0, end < 0 ? size : end).toString("utf8"); };
  let long: string | null = null;
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0;) {
    const size = parseInt(text(at + 124, 12).trim() || "0", 8), type = String.fromCharCode(tar[at + 156]!), body = at + 512;
    if (!Number.isSafeInteger(size) || size < 0 || body + size > tar.length) throw new Error("the archive is damaged");
    const prefix = text(at + 345, 155), name: string = long ?? (prefix ? `${prefix}/` : "") + text(at, 100);
    long = null;
    if (type === "x") long = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(tar.subarray(body, body + size).toString("utf8"))?.[1] ?? null;
    else if (type === "L") long = text(body, size);
    else if (type === "0" || type === "\0") {
      const path = name.split("/").slice(1);
      if (path.length > 0 && path.every((p) => p !== "" && p !== "." && p !== ".." && !/[\\:]/.test(p)) && /(^package\.json|\.d\.[cm]?ts)$/.test(path.join("/"))) files.set(path.join("/"), tar.subarray(body, body + size));
    }
    at = body + Math.ceil(size / 512) * 512;
  }
  return files;
}

async function fromNpm(name: string, installed: string, cache: string, get: typeof fetch, log: (line: string) => void): Promise<{ dir: string; types: string } | string> {
  const twin = typesName(name);
  const answer = await get(`${REGISTRY}/${twin.replace("/", "%2f")}`, { headers: { accept: "application/vnd.npm.install-v1+json" } });
  if (answer.status === 404) return `npm has no ${twin}`;
  if (!answer.ok) return `npm answered ${answer.status} for ${twin}`;
  const { versions } = await answer.json() as { versions: Record<string, { deprecated?: string; dist: { tarball: string; integrity?: string } }> };
  const version = matchingTypes(installed, Object.keys(versions).filter((v) => !versions[v]!.deprecated));
  if (version === null) return `no version of ${twin} is for ${installed}`;
  const dir = join(cache, "types", `${twin.slice("@types/".length)}@${version}`), types = `${twin}@${version}`;
  if (existsSync(join(dir, "package.json"))) return { dir, types };
  const { tarball, integrity } = versions[version]!.dist, hash = /(?:^| )sha512-([\w+/=]+)/.exec(integrity ?? "")?.[1];
  if (!tarball.startsWith(`${REGISTRY}/`) || !hash) return `${types} has no checked download`;
  const file = await get(tarball);
  if (!file.ok) return `npm answered ${file.status} for ${types}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (createHash("sha512").update(bytes).digest("base64") !== hash) return `the download of ${types} does not match npm's hash`;
  const files = declarationsIn(bytes), tmp = `${dir}.${process.pid}.partial`;
  for (const [path, body] of files) { mkdirSync(dirname(join(tmp, path)), { recursive: true }); writeFileSync(join(tmp, path), body); }
  rmSync(dir, { recursive: true, force: true });
  renameSync(tmp, dir);
  log(`project-gen: downloaded ${types} (${Math.ceil(bytes.length / 1024)} KB, ${files.size} files) into the build cache`);
  return { dir, types };
}

/** Where the published types of each package are. `root` is the project. */
export async function publishedTypes(packages: readonly string[], root: string, options: PublishedTypesOptions = {}): Promise<PublishedTypes[]> {
  const log = options.log ?? (() => {}), out: PublishedTypes[] = [];
  let cache = options.cache, offline = "";
  for (const name of [...new Set(packages)].sort()) {
    const dir = up(root, name), m = dir === null ? null : manifestOf(dir);
    if (dir === null || m === null || !m.version) { out.push({ package: name, version: "", from: "none", why: "not installed" }); continue; }
    const found = { package: name, version: m.version };
    if (m.types !== undefined || m.typings !== undefined || (typeof m.exports === "object" && JSON.stringify(m.exports).includes('"types"')) || existsSync(join(dir, "index.d.ts"))) { out.push({ ...found, from: "package", dir }); continue; }
    const twin = up(root, typesName(name));
    if (twin !== null) { out.push({ ...found, from: "installed", dir: twin, types: `${typesName(name)}@${manifestOf(twin)?.version ?? "?"}` }); continue; }
    const none = (why: string): void => { out.push({ ...found, from: "none", why }); };
    if (options.lookup === "installed") { none(`${typesName(name)} is not installed`); continue; }
    if (m.private || (m.publishConfig?.registry && !m.publishConfig.registry.startsWith(REGISTRY))) { none("a private package: npm was not asked"); continue; }
    if (offline) { none(offline); continue; }
    if (cache === undefined) cache = await prepareBuildCacheRoot(buildCacheRoot());
    if (cache === null) { none("there is no build cache to download into"); continue; }
    try {
      const got = await fromNpm(name, m.version, cache, options.fetch ?? fetch, log);
      if (typeof got === "string") none(got); else out.push({ ...found, from: "npm", ...got });
    } catch (e) { none(offline = `npm could not be reached (${e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e)})`); }
  }
  return out;
}
