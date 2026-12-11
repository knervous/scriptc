/* The stylesheets a page's scripts import (`import "./panel.css"`, `import "widgets/dist/widgets.css"`), which a bundler
 * collects and an executable has no loader for: one sheet per page, in the order the modules run, for the generator to
 * link from the page.
 *
 * The scan is textual over the scripts' module graph, packages included: static imports depth first, then the modules
 * `import()` names. A sheet's `@import` of a local file is put in its place, and a local file `url()` names is shipped
 * beside the sheet under its name and a hash of its bytes. A CSS module (`import styles from "./x.module.css"`) joins
 * with its local names scoped as the compiler's class map names them (frontend/css-modules.ts). What it can't do is a
 * note: names taken from a stylesheet that is not a CSS module, a preprocessor's file, a file that is missing. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isCssModuleSpecifier, scopeCssModule } from "../frontend/css-modules.js";
import { isNodeModulesPath, resolveBareModule, resolveExports, resolveRelativeModule } from "../frontend/resolve.js";

export interface PageStyles {
  /** The sheet's text; empty when the scripts import no stylesheet. */
  css: string;
  /** The stylesheets in it, in order. */
  sheets: string[];
  /** The files it names: their source, and their name beside the sheet. */
  files: { source: string; name: string }[];
  notes: string[];
}

const IMPORTS = /\b(?:import|export)\b\s*(?:type\s+)?(?:([^"'`;()]+?)\s*\bfrom\s*)?["']([^"'\s]+)["']|\bimport\s*\(\s*["']([^"'\s]+)["']\s*\)/g;
const COMMENTS = /\/\*[\s\S]*?\*\//g;
const PREPROCESSED = /\.(?:scss|sass|less|styl)$/;
const isFile = (path: string): boolean => existsSync(path) && statSync(path).isFile();

/** The file a package specifier with a path names (`widgets/dist/widgets.css`): its exports map's, else the path itself. */
function packageFile(from: string, spec: string): string | null {
  const parts = spec.split("/"), name = parts.slice(0, spec.startsWith("@") ? 2 : 1).join("/"), rest = spec.slice(name.length + 1);
  for (let dir = dirname(from); ; dir = dirname(dir)) {
    const root = join(dir, "node_modules", name);
    if (existsSync(root)) {
      let exports: unknown;
      try { exports = (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { exports?: unknown }).exports; } catch { /* no exports map */ }
      const target = exports === undefined ? null : resolveExports(exports as never, rest === "" ? "." : `./${rest}`, new Set(["style", "import", "default"]));
      const file = join(root, target ?? rest);
      return isFile(file) ? file : null;
    }
    if (dirname(dir) === dir) return null;
  }
}

/** The module a specifier names: a package's shipped JavaScript, or the program's own source. */
function moduleFile(from: string, spec: string, mapped: (from: string, spec: string) => string | null, kind: "import" | "require" = "import"): string | null {
  if (spec.startsWith(".")) {
    if (!isNodeModulesPath(from)) return resolveRelativeModule(from, spec);
    const base = resolve(dirname(from), spec);
    return [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, join(base, "index.js")].find(isFile) ?? null;
  }
  return mapped(from, spec) ?? resolveBareModule(from, spec, "js-only", kind)?.typesFile ?? null;
}

export interface PageModules {
  modules: { file: string; text: string }[];
  /** The stylesheets they import, in order. `bound`: the import takes names from it. */
  sheets: { from: string; spec: string; bound: boolean; target: string | null }[];
}

const REQUIRES = /\brequire\s*\(\s*["']([^"'\s]+)["']\s*\)/g;

/** The modules `scripts` reach, in the order they run. `mapped`: what the project's `paths` name. `compiled` gives the
 * program's own files as JavaScript, so an import that only names types is no edge, and has the scan follow the
 * `require("x")` calls of packages too. */
export function pageModules(scripts: readonly string[], mapped: (from: string, spec: string) => string | null = () => null, compiled?: (file: string, text: string) => string): PageModules {
  const out: PageModules = { modules: [], sheets: [] }, seen = new Set<string>(), later: string[] = [];
  const visit = (file: string): void => {
    if (seen.has(file) || /\.d\.[mc]?ts$/.test(file) || !/\.[mc]?[jt]sx?$/.test(file)) return;
    seen.add(file);
    let text: string;
    const inPackage = isNodeModulesPath(file);
    try {
      text = readFileSync(file, "utf8");
      if (compiled && !inPackage) text = compiled(file, text);
      text = text.replace(COMMENTS, (c) => c.replace(/[^\n]+/g, " ")).replace(/^\s*\/\/[^\n]*/gm, "");
    } catch { return; }
    for (const m of text.matchAll(IMPORTS)) {
      const spec = m[2] ?? m[3]!;
      if (/^import\s+type\b/.test(m[0]) || /^[a-z][a-z0-9+.-]*:/i.test(spec)) continue;
      if (spec.endsWith(".css") || PREPROCESSED.test(spec)) {
        out.sheets.push({ from: file, spec, bound: m[1] !== undefined, target: spec.startsWith(".") ? resolve(dirname(file), spec) : mapped(file, spec) ?? packageFile(file, spec) });
        continue;
      }
      const target = moduleFile(file, spec, mapped);
      if (target === null) continue;
      if (m[3] === undefined) visit(target); else later.push(target);
    }
    if (compiled && inPackage) for (const m of text.matchAll(REQUIRES)) {
      const target = moduleFile(file, m[1]!, mapped, "require");
      if (target !== null) visit(target);
    }
    out.modules.push({ file, text });
  };
  for (const script of scripts) visit(resolve(script));
  while (later.length > 0) visit(later.shift()!);
  return out;
}

const REFERENCE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s][^)]*?))\s*\)/g;
const IMPORT_RULE = /@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^"');\s]+))\s*\)?\s*([^;]*);/g;
/** Whether a reference in a sheet names a file beside it. */
const local = (ref: string): boolean => ref !== "" && !/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(ref);
/** A package's own workers: `new Worker(new URL("x.js", import.meta.url))` in a module of node_modules the scripts reach, and
 * workers started from a blob URL anywhere, which hold their code as text and can't be compiled. */
export function packageWorkers({ modules }: PageModules): { workers: { source: string; file: string; line: number }[]; blobs: { file: string; line: number }[] } {
  const workers = new Map<string, { source: string; file: string; line: number }>(), blobs: { file: string; line: number }[] = [];
  const lineAt = (text: string, index: number): number => text.slice(0, index).split("\n").length;
  for (const { file, text } of modules) {
    if (isNodeModulesPath(file)) for (const m of text.matchAll(/\bnew\s+(?:[\w$]+\.)*Worker\s*\(\s*new\s+URL\s*\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url\s*\)/g)) {
      const source = resolve(dirname(file), plain(m[1]!));
      if (local(m[1]!) && isFile(source) && !workers.has(source)) workers.set(source, { source, file, line: lineAt(text, m.index) });
    }
    const blob = /\bnew\s+(?:[\w$]+\.)*Worker\s*\(/.test(text) ? /\bnew\s+(?:[\w$]+\.)*Blob\s*\(/.exec(text) : null;
    if (blob !== null && text.includes("createObjectURL")) blobs.push({ file, line: lineAt(text, blob.index) });
  }
  return { workers: [...workers.values()], blobs };
}

const plain = (ref: string): string => ref.replace(/[?#].*$/, "");

/** The files a stylesheet names beside it, its `@import`s' too: each with its path from the sheet's folder. */
export function sheetReferences(sheet: string, from = dirname(sheet), seen = new Set<string>()): string[] {
  if (seen.has(sheet) || !isFile(sheet)) return [];
  seen.add(sheet);
  const text = readFileSync(sheet, "utf8").replace(COMMENTS, " "), out: string[] = [];
  for (const m of [...text.matchAll(IMPORT_RULE), ...text.matchAll(REFERENCE)]) {
    const ref = m[1] ?? m[2] ?? m[3]!;
    if (!local(ref)) continue;
    const file = resolve(dirname(sheet), plain(ref));
    if (isFile(file)) out.push(relative(from, file).split(sep).join("/"), ...(extname(file) === ".css" ? sheetReferences(file, from, seen) : []));
  }
  return [...new Set(out)];
}

export function pageStyles(page: PageModules, app: string): PageStyles {
  const sheets: string[] = [], files = new Map<string, string>(), notes: string[] = [], remote: string[] = [];
  const shown = (file: string): string => { const r = relative(app, file); return (r.startsWith("..") || isAbsolute(r) ? file : r).split(sep).join("/"); };
  const bundled = (sheet: string, stack: readonly string[]): string => {
    const imported: string[] = [];
    const text = readFileSync(sheet, "utf8").replace(COMMENTS, "").replace(/@charset\s+"[^"]*"\s*;/gi, "").replace(IMPORT_RULE, (rule, a?: string, b?: string, c?: string, media?: string) => {
      const ref = a ?? b ?? c!;
      if (!local(ref)) { remote.push(rule); return ""; }
      const beside = resolve(dirname(sheet), plain(ref)), file = isFile(beside) ? beside : packageFile(sheet, plain(ref.replace(/^~/, "")));
      if (file === null) { notes.push(`${shown(sheet)} imports ${ref}, which is missing`); return ""; }
      if (stack.includes(file)) return "";
      const inner = bundled(file, [...stack, file]), condition = media!.trim();
      if (/^(?:layer|supports)\b/.test(condition)) notes.push(`${shown(sheet)}: the ${condition} of its @import of ${ref} is dropped`);
      imported.push(condition === "" || /^(?:layer|supports)\b/.test(condition) ? inner : `@media ${condition} {\n${inner}\n}`);
      return "";
    });
    const own = text.replace(REFERENCE, (whole, a?: string, b?: string, c?: string) => {
      const ref = a ?? b ?? c!;
      if (!local(ref)) return whole;
      const file = resolve(dirname(sheet), plain(ref));
      if (!isFile(file)) { notes.push(`${shown(sheet)} names ${ref}, which is missing (an asset the package's build copies in?)`); return whole; }
      let name = files.get(file);
      if (name === undefined) {
        const ext = extname(file);
        files.set(file, name = `${basename(file, ext).replace(/[^\w-]/g, "_")}-${createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8)}${ext}`);
      }
      return `url("${name}${ref.slice(plain(ref).length)}")`;
    });
    return [...imported, own].join("\n");
  };
  const parts: string[] = [];
  for (const { from, spec, bound, target } of page.sheets) {
    if (PREPROCESSED.test(spec)) { notes.push(`${shown(from)} imports ${spec}, which needs its preprocessor: import the CSS it makes`); continue; }
    const module = isCssModuleSpecifier(spec);
    if (bound && !module) { notes.push(`${shown(from)} imports names from ${spec}, which is not a CSS module (.module.css): class maps are not supported natively`); continue; }
    if (target === null || !isFile(target)) { notes.push(`${shown(from)} imports ${spec}, which is missing`); continue; }
    if (sheets.includes(target)) continue;
    sheets.push(target);
    const text = bundled(target, [target]).trim();
    parts.push(`/* ${shown(target)} */\n${module ? scopeCssModule(target, text, readFileSync(target, "utf8")).css : text}\n`);
  }
  return { css: [...remote, ...parts].join("\n"), sheets, files: [...files].map(([source, name]) => ({ source, name })), notes };
}
