/* A package as a program (`scriptw project-gen zod`, `scriptw migrate ./packages/core`): the generated entry that lets
 * the tools read and run code that has no program of its own.
 *
 * - The target is an installed package's name, or a directory with a package.json. An installed package is compiled in
 *   under its own name; a package's own source directory is the program's source. Its installed dependencies and peers
 *   are compiled in with it.
 * - The entry imports the package and hands the page its exports, its examples and a pool of argument values
 *   (`globalThis.__scriptwPackage`), all compiled. project-gen's page then runs the examples and calls the exports
 *   (explore-package.ts). migrate reads an entry with the exports only.
 * - The examples are the JavaScript and TypeScript blocks of the README and the `@example` blocks of the package's
 *   sources. A name an example does not define is the export of that name, else the package itself (`_.chunk(...)`).
 *   A README block without an import also gets the blocks before it, back to the last one with an import. A block that
 *   imports another package, or does not parse, is left out. */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { Script } from "node:vm";

export interface PackageTarget {
  name: string;
  dir: string;
  /** The module the package's "." names, as a browser build takes it. */
  entry: string;
  /** What the generated entry imports: the package's name, or its entry file by path. */
  specifier: string | null;
  /** The packages compiled in: the package itself when installed, and its installed dependencies and peers. */
  packages: string[];
  /** The project: the directory that holds node_modules, or the package's own. */
  root: string;
}

interface Manifest { name?: string; main?: string; module?: string; browser?: unknown; source?: string; exports?: unknown; dependencies?: Record<string, string>; peerDependencies?: Record<string, string> }
const manifestOf = (dir: string): Manifest | null => { try { return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Manifest; } catch { return null; } };
const isFile = (path: string): boolean => { try { return statSync(path).isFile(); } catch { return false; } };
const isDir = (path: string): boolean => { try { return statSync(path).isDirectory(); } catch { return false; } };
const slashed = (path: string): string => path.split(sep).join("/");
const SOURCES = ["", ".js", ".mjs", ".cjs", ".ts", ".mts", ".tsx", ".jsx", "/index.js", "/index.mjs", "/index.ts", "/index.tsx"];

/** An installed package's directory, as resolution from `from` finds it. */
function installed(name: string, from: string): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    const at = join(dir, "node_modules", name);
    if (existsSync(join(at, "package.json"))) return at;
    if (dirname(dir) === dir) return null;
  }
}

/** The files an exports entry may name, in a browser build's order. */
function conditions(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(conditions);
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).filter(([k]) => ["browser", "module", "import", "default", "require"].includes(k)).flatMap(([, v]) => conditions(v));
}

function entryOf(dir: string, m: Manifest): string | null {
  const dot = m.exports !== null && typeof m.exports === "object" && !Array.isArray(m.exports) && "." in m.exports ? (m.exports as Record<string, unknown>)["."] : m.exports;
  const named = [...conditions(dot), ...(typeof m.module === "string" ? [m.module] : []), ...(typeof m.main === "string" ? [m.main] : [])];
  const find = (path: string): string | null => { for (const end of SOURCES) if (isFile(path + end)) return path + end; return null; };
  for (const file of named) { const hit = /\.d\.[cm]?ts$/.test(file) ? null : find(join(dir, file)); if (hit) return hit; }
  // Not built: the source a build output comes from (dist/index.js from src/index.ts), then the usual entries.
  const sources = [m.source, ...named.map((f) => f.replace(/^(\.\/)?(dist|lib|build|out|esm|cjs)\//, "src/").replace(/\.[cm]?js$/, "")), "src/index", "index", "src/main"];
  for (const file of sources) { const hit = file ? find(join(dir, file)) : null; if (hit) return hit; }
  return null;
}

/** The package `given` names, or null when it is a source file (or nothing a package could be). */
export function packageTarget(given: string, cwd: string): PackageTarget | null {
  const path = resolve(cwd, given);
  if (isFile(path)) return null;
  const dir = isDir(path) && manifestOf(path) ? path : /^(@[\w.-]+\/)?[\w.-]+$/.test(given) && given !== "." && given !== ".." ? installed(given, cwd) : null;
  const m = dir === null ? null : manifestOf(dir);
  if (dir === null || m === null) return null;
  const at = slashed(dir), k = at.lastIndexOf("/node_modules/"), name = k >= 0 ? at.slice(k + "/node_modules/".length) : m.name ?? basename(dir);
  const entry = entryOf(dir, m);
  if (entry === null) throw new Error(`the package ${name} has no entry file (its exports, module, main and src/index were tried in ${dir})`);
  const packages = new Set<string>(k >= 0 ? [name] : []);
  const add = (of: Manifest, from: string): void => {
    for (const dep of Object.keys({ ...of.dependencies, ...of.peerDependencies })) {
      const home = packages.has(dep) || dep.startsWith("@types/") ? null : installed(dep, from), next = home === null ? null : manifestOf(home);
      if (home !== null && next !== null) { packages.add(dep); add(next, home); }
    }
  };
  add(m, dir);
  return { name, dir, entry, specifier: k >= 0 ? name : null, packages: [...packages], root: k >= 0 ? at.slice(0, k) || "/" : dir };
}

/** The files the entry reaches through relative imports (its own code). */
function moduleFiles(entry: string): string[] {
  const seen = new Set<string>([entry]), queue = [entry];
  for (let file = queue.shift(); file !== undefined && seen.size < 4000; file = queue.shift()) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*["'](\.{1,2}\/[^"'\n]+)["']/g)) {
      const base = resolve(dirname(file), m[1]!);
      const hit = [base, base.replace(/\.js$/, ".ts"), base.replace(/\.js$/, ".tsx")].flatMap((b) => SOURCES.map((end) => b + end)).find(isFile);
      if (hit && !seen.has(hit)) { seen.add(hit); queue.push(hit); }
    }
  }
  return [...seen];
}

export interface PackageExample { at: string; code: string; names: string[] }

const WORDS = new Set(("abstract arguments as async await break case catch class const continue debugger default delete do else enum export extends false finally for from function get if implements import in instanceof interface let new null of package private protected public return set static super switch this throw true try typeof undefined var void while with yield " +
  // Page globals Node lacks.
  "window document self location history screen alert confirm prompt requestAnimationFrame cancelAnimationFrame localStorage sessionStorage indexedDB Image Audio Option Node Element HTMLElement HTMLCanvasElement HTMLInputElement HTMLVideoElement HTMLImageElement OffscreenCanvas FileReader XMLHttpRequest Worker SharedWorker MutationObserver ResizeObserver IntersectionObserver DOMParser DOMMatrix Path2D ImageData innerWidth innerHeight devicePixelRatio getComputedStyle createImageBitmap").split(" "));

let strip: ((code: string) => string) | null | undefined;
/** TypeScript's types removed (Node's own stripper, where it has one); null when it cannot. */
function withoutTypes(code: string): string | null {
  if (strip === undefined) strip = (createRequire(import.meta.url)("node:module") as { stripTypeScriptTypes?: (code: string) => string }).stripTypeScriptTypes ?? null;
  if (strip === null) return null;
  // (Its first use prints an ExperimentalWarning.)
  const warn = process.emitWarning;
  process.emitWarning = (() => {}) as typeof process.emitWarning;
  try { return strip(code); } catch { return null; } finally { process.emitWarning = warn; }
}

const parses = (code: string): boolean => { try { new Script(`"use strict"; (async () => {${code}\n})`); return true; } catch { return false; } };

/** One example's body: its imports of the package as bindings, its exports as declarations. Null when it needs another
 * module or does not parse. */
export function exampleBody(code: string, name: string): { code: string; names: string[] } | null {
  let foreign = false;
  const own = (spec: string): boolean => { if (spec !== name) foreign = true; return spec === name; };
  // The bindings an import makes, each by the rule for undefined names; `import { a as b }` renames.
  const renamed: string[] = [];
  let body = code
    .replace(/^[ \t]*import\s+(?:type\s+)?([^"';]*?)\s*from\s*["']([^"']+)["'];?/gm, (whole, what: string, spec: string) => {
      if (!/^[ \t]*import\s+type\b/.test(whole) && own(spec)) for (const m of what.matchAll(/([\w$]+)\s+as\s+([\w$]+)/g)) renamed.push(`const ${m[2]} = ${m[1]};`);
      return "";
    })
    .replace(/^[ \t]*import\s*["']([^"']+)["'];?/gm, (_, spec: string) => { own(spec); return ""; })
    .replace(/\brequire\(\s*["']([^"']+)["']\s*\)/g, (_, spec: string) => { own(spec); return "$package"; })
    .replace(/^([ \t]*)export\s+default\s+/gm, "$1void ").replace(/^([ \t]*)export\s+(?=const|let|var|function|class|async)/gm, "$1");
  if (foreign || /\bimport\s*\(/.test(body) || body.trim() === "") return null;
  body = `${renamed.join(" ")}${body}`;
  if (!parses(body)) {
    const plain = withoutTypes(body);
    if (plain === null || !parses(plain)) return null;
    body = plain;
  }
  // Every other name it mentions, outside strings and comments. Names it declares itself shadow theirs.
  const bare = body.replace(/\/\*[\s\S]*?\*\/|(?<![:"'`\\])\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, " ");
  const names = new Set([...bare.matchAll(/(?<![\w$.#@])[A-Za-z_$][\w$]*/g)].map((m) => m[0]).filter((w) => !WORDS.has(w) && !(w in globalThis)));
  for (const m of bare.matchAll(/\.\.\.([A-Za-z_$][\w$]*)/g)) if (!WORDS.has(m[1]!) && !(m[1]! in globalThis)) names.add(m[1]!);
  const params = [...names].sort();
  try { new Script(`"use strict"; ((${params.join(", ")}) => async () => {${body}\n})`); } catch { return null; }
  return { code: body, names: params };
}

/** The package's examples: its README's code blocks and its sources' @example blocks, each once. */
export function packageExamples(target: PackageTarget): PackageExample[] {
  const out: PackageExample[] = [], seen = new Set<string>();
  const add = (at: string, text: string): boolean => {
    const body = exampleBody(text, target.name);
    if (body === null || seen.has(body.code)) return false;
    seen.add(body.code);
    out.push({ at, ...body });
    return true;
  };
  const line = (text: string, at: number): number => text.slice(0, at).split("\n").length;
  const readme = ["README.md", "readme.md", "Readme.md"].map((f) => join(target.dir, f)).find(isFile);
  if (readme) {
    const text = readFileSync(readme, "utf8");
    let lead: string[] = [];
    for (const m of text.matchAll(/^[ \t]*```[ \t]*(js|javascript|mjs|cjs|ts|typescript|mts)\b[^\n]*\n([\s\S]*?)^[ \t]*```/gim)) {
      const code = m[2]!, at = `${basename(readme)}:${line(text, m.index)}`;
      if (/^[ \t]*import\b|\brequire\(/m.test(code)) { lead = [code]; add(at, code); continue; }
      if (!add(at, [...lead, code].join("\n")) && lead.length > 1) add(at, [lead[0], code].join("\n"));
      lead.push(code);
    }
  }
  for (const file of moduleFiles(target.entry)) {
    const text = readFileSync(file, "utf8");
    if (!text.includes("@example")) continue;
    for (const doc of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
      const clean = doc[0].slice(3, -2).replace(/^[ \t]*\* ?/gm, "");
      for (const m of clean.matchAll(/^[ \t]*@example\b([\s\S]*?)(?=^[ \t]*@[a-z]+\b|(?![\s\S]))/gm)) {
        const code = m[1]!.replace(/^[ \t]*<caption>.*<\/caption>/m, "").replace(/^[ \t]*```.*$/gm, "");
        add(`${slashed(relative(target.dir, file))}:${line(text, doc.index)}`, code);
      }
    }
  }
  return out;
}

const HEAD = `// @ts-nocheck
// Generated by scriptw (profile/package-program.ts): a package as a program. Written again by each run.
`;

/** The generated entry's text. */
function programText(target: PackageTarget, file: string, examples: readonly PackageExample[] | null): string {
  const spec = target.specifier ?? `./${slashed(relative(dirname(file), target.entry))}`.replace("./../", "../");
  // A CommonJS package is its module.exports, which a default import binds.
  const text = readFileSync(target.entry, "utf8"), cjs = /\.cjs$/.test(target.entry) || (/\.js$/.test(target.entry) && !/^\s*(?:import|export)\b/m.test(text));
  const head = `${HEAD}import ${cjs ? "lib" : "* as lib"} from ${JSON.stringify(spec)};\n/** @type {any} */\nconst $package = lib;\n`;
  if (examples === null) return `${head}globalThis.__scriptwPackage = { lib: $package };\n`;
  return `${head}const main = () => { const d = $package.default; return d === undefined || d === null ? $package : d; };
const pick = (name) => {
  if (name in $package) return $package[name];
  const d = main();
  return (typeof d === "object" || typeof d === "function") && name in d ? d[name] : d;
};
const examples = [];
const example = (at, names, make) => { examples.push({ at, run: () => make(...names.map((n) => n === "$package" ? main() : pick(n)))() }); };
// Fresh argument values each time: the calls may change them.
const pool = () => [
  0, 1, 2, -1, 2.5, 100, "", "a", "hello world", "12", "a: 1\\nb: [x, 2]", '{"a":1}', "#ff8800", true, false, null, undefined,
  [1, 2, 3], ["b", "a"], [], [{ a: 1, b: 2 }, { a: 3, b: 4 }], [[1, 2], [3, 4]], { a: 1, b: "x" }, { a: { b: [1, 2] } }, {}, { x: 1, y: 2, z: 3 },
  (x) => x, (a, b) => a < b, () => 1, (x) => x !== null && x !== undefined, new Date(0), /a/g, new Map([["a", 1]]), new Set([1, 2]),
  new Uint8Array([1, 2, 3, 4]), new Float32Array(9), new Error("e"),
];
${examples.map((e) => `example(${JSON.stringify(e.at)}, ${JSON.stringify(e.names)}, (${e.names.join(", ")}) => async () => {${e.code}\n});\n`).join("")}globalThis.__scriptwPackage = { lib: $package, examples, pool };
`;
}

/** Writes the generated entry for `target` into `dir` and answers its path. \`examples\`: with the package's examples and
 * argument pool, for a run. */
export function writePackageProgram(target: PackageTarget, dir: string, examples: boolean): { entry: string; examples: number } {
  const found = examples ? packageExamples(target) : null;
  const file = join(dir, examples ? "main.mjs" : "exports.mjs"), text = programText(target, file, found);
  mkdirSync(dir, { recursive: true });
  if (!isFile(file) || readFileSync(file, "utf8") !== text) writeFileSync(file, text);
  return { entry: file, examples: found?.length ?? 0 };
}

/** A tool's settings with a package for its entry, as settings over the generated program: its results go to
 * .scriptw/packages/<name> in the project unless told otherwise, and its `any` values are compiled values. Null when the
 * entry is a source file. */
export function packageProject(entry: string, out: string | undefined, examples: boolean, cwd = process.cwd()): { entry: string; out: string; root: string; package: string; packages: string[]; examples: number } | null {
  const target = packageTarget(entry, cwd);
  if (target === null) return null;
  const dir = out === undefined ? join(target.root, ".scriptw", "packages", target.name) : resolve(cwd, out);
  return { out: dir, root: target.root, package: target.name, packages: target.packages, ...writePackageProgram(target, join(dir, "program"), examples) };
}
