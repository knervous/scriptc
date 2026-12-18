/* The two resolution worlds of a program that holds a Node side and its pages in one (an Electron app compiled whole:
 * project-gen --electron --native, CompileBaseOptions.nodeResolutionModules).
 *
 * Electron's main process is Node: a package it imports answers with Node's conditions (`node`, `import` or `require`,
 * `default`), as Node and the app's bundler for the main process (electron-vite's server-side build) answer. A page's
 * modules answer with the page bundler's (`browser` and `module` first, as npm-static's transform hoists them on the
 * browser target). `when-exit` is the case that made this: `{ "node": "./dist/node/index.js", "default":
 * "./dist/browser/index.js" }`, whose browser build, run in the main process, made the page's document before a page
 * was named.
 *
 * The world is a property of the importing module: those the option's files reach (the main process's) and nothing
 * else does are the Node world's; the rest are the page's. A module both reach is one module and takes the page's world
 * (the notes name each import there whose Node answer differs). A package file the two worlds reach through different
 * conditions is two files, so two modules.
 *
 * The checker (tsgo) resolves one file per specifier and package.json, so the world travels in the specifier: every
 * package's exports gain the Node world's subpaths under NODE_WORLD_SUBPATH (`./__scriptw_node__` beside `.`,
 * `./__scriptw_node__/x` beside `./x`, made with Node's conditions), and a Node-world module's import of a package whose
 * Node answer differs from the page's names that subpath (`when-exit` becomes `when-exit/__scriptw_node__` in the text
 * the checker and the lowering read). Both resolvers answer the subpath through the same exports, so they agree by
 * construction, and the world is in every resolution's key: its specifier.
 *
 * Which modules are whose is decided before the program loads (the checker reads the rewritten text), by a scan over
 * the module graph with this resolver: the page world from the program's entry (stopping at the option's files), then
 * the Node world from the option's files. The scan reads each file's import, export-from, import(), require(),
 * module.require(), esbuild's __require() and createRequire(…)() sites with a small JavaScript tokenizer
 * (moduleSpecifierSites). Once the program has loaded, its own syntax trees are read for the same sites
 * (resolutionWorldMisses): a module the scan reached with a site the tokenizer did not see would load in a world nobody
 * decided, and the build fails there instead. */

import { isAbsolute, relative } from "node:path";
import type { ScrDiagnostic } from "../diagnostics/diagnostic.js";
import { iceDiag } from "../diagnostics/diagnostic.js";
import * as ts from "./ts7/syntax.js";
import { canonicalBuiltinModule } from "./builtin-modules.js";
import { browserTarget, isHostModule, nodeResolutionConditions, nodeResolutionModules, pageWorkerRoots } from "./browser-target.js";
import { trackedReadFile, trackedRealpath } from "./input-tracker.js";
import { isNodeModulesPath, resolveBareModule, resolvePackageRelative, resolveProjectModule, resolveRelativeModule } from "./resolve.js";
import { isRelativeSpecifier, packageNameOfSpecifier } from "./workspace-registry.js";

/** The subpath a package's Node-world exports sit under. */
export const NODE_WORLD_SUBPATH = "__scriptw_node__";

/** Whether this compile resolves in two worlds (a native page program with nodeResolutionModules). */
export const resolutionWorldsActive = (): boolean => browserTarget() && nodeResolutionModules() !== null;

/** A bare specifier's Node-world spelling: `pkg` → `pkg/__scriptw_node__`, `@s/pkg/sub` → `@s/pkg/__scriptw_node__/sub`. */
export function nodeWorldSpecifier(spec: string): string {
  const name = packageNameOfSpecifier(spec);
  return `${name}/${NODE_WORLD_SUBPATH}${spec.slice(name.length)}`;
}

/** An exports target as the Node world's conditions answer it (nodeResolutionConditions: `node`, and `module` under a
 * Vite build), for the bundler condition sets both resolvers match: each of those conditions splices in at its key (a
 * target string under `import` and `require`, a condition object's entries inline), so earlier keys still win, as Node
 * and Vite take the first matching key; `browser`, and `module` where Node resolves, go, since they never match there. */
function nodeWorldTarget(value: unknown, conditions: readonly string[]): unknown {
  if (Array.isArray(value)) return value.map((v) => nodeWorldTarget(v, conditions));
  if (value === null || typeof value !== "object") return value;
  const unmatched = (key: string): boolean => (key === "browser" || key === "module" || key === "node") && !conditions.includes(key);
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    if (unmatched(key)) continue;
    if (!conditions.includes(key)) {
      if (!(key in out)) out[key] = nodeWorldTarget(inner, conditions);
      continue;
    }
    // (A condition object is answered first, so a condition inside it splices too: `module: { node: … }`.)
    const spliced = inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? nodeWorldTarget(inner, conditions) as Record<string, unknown>
      : { import: inner, require: inner };
    for (const [k, v] of Object.entries(spliced)) {
      if (!(k in out)) out[k] = v;
    }
  }
  return out;
}

/** A package.json's exports with the Node world's subpaths beside the page's (in place), when this compile resolves in
 * two worlds. Exports written as one target or one condition object are the "." subpath's. Applied by both resolvers
 * (resolve.ts, and the tsgo host's package.json shadow) to the exports as written, before npm-static's transform. */
export function withNodeWorldSubpaths(pkg: Record<string, unknown>): void {
  if (!resolutionWorldsActive()) return;
  const exports = pkg["exports"];
  if (exports === undefined || exports === null) return;
  let map: Record<string, unknown>;
  if (typeof exports === "string" || Array.isArray(exports)) map = { ".": exports };
  else if (typeof exports === "object") {
    const keys = Object.keys(exports);
    const subpaths = keys.filter((k) => k.startsWith("."));
    if (subpaths.length > 0 && subpaths.length < keys.length) return; // invalid: Node refuses the mix
    map = subpaths.length > 0 ? exports as Record<string, unknown> : { ".": exports };
  } else return;
  const twin = (key: string): string => key === "." ? `./${NODE_WORLD_SUBPATH}` : `./${NODE_WORLD_SUBPATH}${key.slice(1)}`;
  if (Object.keys(map).some((k) => k === twin(".") || k.startsWith(`${twin(".")}/`))) return;
  const out: Record<string, unknown> = { ...map };
  const conditions = nodeResolutionConditions();
  for (const [key, value] of Object.entries(map)) out[twin(key)] = nodeWorldTarget(value, conditions);
  pkg["exports"] = out;
}

/** The package.json text the tsgo host serves in a program that resolves in two worlds: the Node world's subpaths
 * beside the page's (withNodeWorldSubpaths), or undefined (the file as it is). */
export function nodeWorldPackageJson(path: string): string | undefined {
  if (!resolutionWorldsActive() || !/(?:^|[\\/])package\.json$/.test(path)) return undefined;
  const text = trackedReadFile(path);
  if (text === null) return undefined;
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { return undefined; }
  if (doc === null || typeof doc !== "object" || Array.isArray(doc) || (doc as Record<string, unknown>)["exports"] === undefined) return undefined;
  withNodeWorldSubpaths(doc as Record<string, unknown>);
  return JSON.stringify(doc);
}

/* ── the plan ─────────────────────────────────────────────────────────── */

interface Plan {
  key: string;
  /** Node-world modules (realpaths) and the specifiers each names that take the Node world's subpath. */
  rewrites: Map<string, Set<string>>;
  notes: string[];
  /** Every module the scan reached (realpaths), in either world. */
  scanned: Set<string>;
}

let entry: string | null = null;
let plan: Plan | null = null;
const sitesCache = new Map<string, readonly SpecifierSite[]>();
const realpaths = new Map<string, string>();

/** The program's entry, for the page world's scan (loadProgram, before its host reads a file). */
export function setResolutionWorldEntry(entryPath: string): void {
  entry = entryPath;
}

/** Resolver state is per compile (clearResolveCaches). */
export function clearResolutionWorlds(): void {
  entry = null;
  plan = null;
  sitesCache.clear();
  realpaths.clear();
}

/** What the plan noted: imports in modules both worlds reach whose Node answer differs from the page's. */
export function resolutionWorldNotes(): readonly string[] {
  return plan?.notes ?? [];
}

function real(file: string): string {
  let r = realpaths.get(file);
  if (r === undefined) realpaths.set(file, r = (trackedRealpath(file) ?? file).split("\\").join("/"));
  return r;
}

function currentPlan(): Plan | null {
  const nodeRoots = nodeResolutionModules();
  if (!browserTarget() || nodeRoots === null || entry === null) return null;
  const pageRoots = [entry, ...pageWorkerRoots()];
  const key = JSON.stringify([pageRoots, nodeRoots]);
  if (plan?.key !== key) plan = planWorlds(key, pageRoots, nodeRoots);
  return plan;
}

/** A Node-world module's text with its imports of packages whose Node answer differs from the page's naming the Node
 * world's subpath (`"when-exit"` → `"when-exit/__scriptw_node__"`), or null when nothing changes. Lines keep their
 * numbers. */
export function nodeWorldRewrite(path: string, text: string): string | null {
  if (!resolutionWorldsActive()) return null;
  const specs = currentPlan()?.rewrites.get(real(path));
  if (specs === undefined) return null;
  let out = "";
  let at = 0;
  for (const site of moduleSpecifierSites(text)) {
    if (!specs.has(site.spec)) continue;
    out += text.slice(at, site.start + 1) + nodeWorldSpecifier(site.spec);
    at = site.end - 1;
  }
  return at === 0 ? null : out + text.slice(at);
}

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const DECLARATION = /\.d\.(?:[cm]?ts)$/;

function sitesOf(file: string): readonly SpecifierSite[] {
  let sites = sitesCache.get(file);
  if (sites === undefined) {
    const text = SOURCE.test(file) && !DECLARATION.test(file) ? trackedReadFile(file) : null;
    sitesCache.set(file, sites = text === null ? [] : moduleSpecifierSites(text));
  }
  return sites;
}

/** Where one import goes in each world: `page` the page's answer, `node` Node's when it is another file (else null). */
function edgeOf(from: string, site: SpecifierSite, askNode: boolean): { page: string | null; node: string | null } | null {
  const spec = site.spec;
  if (spec.startsWith("node:") || isHostModule(spec)) return null;
  const file = (f: string | null): string | null => f === null || !SOURCE.test(f) || DECLARATION.test(f) ? null : real(f);
  if (isRelativeSpecifier(spec) || spec.startsWith("/")) {
    const target = file(isNodeModulesPath(from) ? resolvePackageRelative(from, spec) : resolveRelativeModule(from, spec));
    return target === null ? null : { page: target, node: null };
  }
  if (canonicalBuiltinModule(spec) !== null) return null;
  const project = file(resolveProjectModule(from, spec));
  if (project !== null) return { page: project, node: null };
  if (spec.startsWith("#")) return null;
  const page = file(resolveBareModule(from, spec, "js-only", site.kind)?.typesFile ?? null);
  const node = askNode ? file(resolveBareModule(from, nodeWorldSpecifier(spec), "js-only", site.kind)?.typesFile ?? null) : null;
  return page === null && node === null ? null : { page, node: node !== page ? node : null };
}

function planWorlds(key: string, pageRoots: readonly string[], nodeRoots: readonly string[]): Plan {
  const nodeStarts = new Set(nodeRoots.map(real));
  // The page world: what the entry reaches without passing through the main process's files.
  const page = new Set<string>();
  const stack = pageRoots.map(real);
  for (let f = stack.pop(); f !== undefined; f = stack.pop()) {
    if (page.has(f) || nodeStarts.has(f)) continue;
    page.add(f);
    for (const site of sitesOf(f)) {
      const e = edgeOf(f, site, false);
      if (e?.page != null) stack.push(e.page);
    }
  }
  // The Node world: what the option's files reach, each import resolved as Node resolves it. A module the page world
  // has too resolves as the page's, whose edges that scan followed.
  const rewrites = new Map<string, Set<string>>();
  const notes: string[] = [];
  const shown = (f: string): string => {
    const at = f.lastIndexOf("/node_modules/");
    if (at >= 0) return f.slice(at + 1);
    const r = relative(process.cwd(), f).split("\\").join("/");
    return r.startsWith("..") || isAbsolute(r) ? f : r;
  };
  const node = new Set<string>();
  const nstack = [...nodeStarts];
  for (let f = nstack.pop(); f !== undefined; f = nstack.pop()) {
    if (node.has(f)) continue;
    node.add(f);
    const shared = page.has(f);
    for (const site of sitesOf(f)) {
      const e = edgeOf(f, site, true);
      if (e === null) continue;
      if (e.node !== null) {
        if (shared) {
          notes.push(`${shown(f)} runs in the main process and in a page, so its import of ${JSON.stringify(site.spec)} resolves as the page's (${e.page === null ? "nothing" : shown(e.page)}), not as Node's (${shown(e.node)})`);
          continue;
        }
        let specs = rewrites.get(f);
        if (specs === undefined) rewrites.set(f, specs = new Set());
        specs.add(site.spec);
      }
      if (!shared) {
        const next = e.node ?? e.page;
        if (next !== null) nstack.push(next);
      }
    }
  }
  return { key, rewrites, notes: [...new Set(notes)], scanned: new Set([...page, ...node]) };
}

/** The module-loading sites of a loaded program's file, read from its syntax tree as the lowering reads them: import
 * and export-from declarations (not type-only), `import x = require("…")`, import(), require(), module.require(),
 * __require() and createRequire(…)(), each with a string or a template with no substitution as its specifier. */
function syntaxSites(sf: ts.SourceFile): { spec: string; kind: "import" | "require"; node: ts.Node }[] {
  const out: { spec: string; kind: "import" | "require"; node: ts.Node }[] = [];
  const text = (n: ts.Node | undefined): string | null => n !== undefined && ts.isStringLiteralLike(n) ? n.text : null;
  const calleeName = (callee: ts.Expression): string | null =>
    ts.isIdentifier(callee) ? callee.text
      : ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.name) ? callee.name.text : null;
  ts.walkPreorder(sf, (n) => {
    if (ts.isImportDeclaration(n)) {
      const spec = text(n.moduleSpecifier);
      if (spec !== null && n.importClause?.isTypeOnly !== true) out.push({ spec, kind: "import", node: n.moduleSpecifier });
    } else if (ts.isExportDeclaration(n)) {
      const spec = text(n.moduleSpecifier);
      if (spec !== null && !n.isTypeOnly) out.push({ spec, kind: "import", node: n.moduleSpecifier! });
    } else if (ts.isImportEqualsDeclaration(n)) {
      if (!n.isTypeOnly && ts.isExternalModuleReference(n.moduleReference)) {
        const spec = text(n.moduleReference.expression);
        if (spec !== null) out.push({ spec, kind: "require", node: n.moduleReference.expression });
      }
    } else if (ts.isCallExpression(n)) {
      const arg = n.arguments.nodes[0];
      const spec = text(arg);
      if (spec === null) return undefined;
      const callee = n.expression;
      if (callee.kind === ts.SyntaxKind.ImportKeyword) out.push({ spec, kind: "import", node: arg! });
      else if (ts.isIdentifier(callee) && (callee.text === "require" || callee.text === "__require")) out.push({ spec, kind: "require", node: arg! });
      else if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "module" &&
          ts.isIdentifier(callee.name) && callee.name.text === "require") out.push({ spec, kind: "require", node: arg! });
      else if (ts.isCallExpression(callee) && calleeName(callee.expression) === "createRequire") out.push({ spec, kind: "require", node: arg! });
    }
    return undefined;
  });
  return out;
}

/** The loaded program's imports that the world scan did not see, in the modules it reached: each would load a module
 * in a world nobody decided (a page's build in the main process, or the reverse), so each fails the build. Empty when
 * the program resolves in one world. `files` are the program's source files. */
export function resolutionWorldMisses(files: readonly ts.SourceFile[]): ScrDiagnostic[] {
  if (!resolutionWorldsActive()) return [];
  const p = currentPlan();
  if (p === null) return [];
  const out: ScrDiagnostic[] = [];
  for (const sf of files) {
    if (!SOURCE.test(sf.fileName) || DECLARATION.test(sf.fileName)) continue;
    const f = real(sf.fileName);
    if (!p.scanned.has(f)) continue;
    // The tokenizer over the text the checker read (a Node-world module's rewritten text), against its syntax tree, site
    // by site: a rewrite reaches only the sites the tokenizer saw, so another site of a specifier it saw elsewhere in
    // the file is a miss all the same.
    const seen = new Map(moduleSpecifierSites(sf.text).map((site) => [site.start, site.spec]));
    for (const site of syntaxSites(sf)) {
      if (seen.get(site.node.getStart(sf)) === site.spec) continue;
      const edge = edgeOf(f, { spec: site.spec, kind: site.kind, start: 0, end: 0 }, true);
      if (edge === null) continue;
      out.push(iceDiag(
        `the main process and its pages resolve packages in two worlds, and the scan that assigns them did not see this ${site.kind === "require" ? "require" : "import"} of ${JSON.stringify(site.spec)} (resolution-worlds.ts): the module it loads would be in a world nobody decided`,
        { file: sf.fileName, start: site.node.getStart(sf), end: site.node.getEnd() },
      ));
    }
  }
  return out;
}

/* ── the tokenizer ────────────────────────────────────────────────────── */

/** One module specifier a source names: the edge's kind and its string literal's span (quotes included). */
export interface SpecifierSite {
  spec: string;
  kind: "import" | "require";
  start: number;
  end: number;
}

/** After these words a `/` starts a regular expression; after any other word, a division. */
const REGEX_AFTER = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await", "extends"]);

/** A token: a string's value is its text with escapes decoded (null when an escape is malformed); a template's is set
 * only for one with no substitution; a `)`'s `closes` names the callee of the call it closes (`createRequire`). */
type Token = { kind: "word" | "string" | "number" | "punct" | "template" | "regex"; value: string | null; start: number; end: number; closes?: string | null };

/** The value of a string or template literal's text between its quotes, its escapes decoded (a line continuation is
 * nothing); null for a malformed escape. */
function cooked(raw: string): string | null {
  if (!raw.includes("\\")) return raw;
  const hex = (from: number, len: number): number | null => {
    const digits = raw.slice(from, from + len);
    return digits.length === len && /^[0-9a-fA-F]+$/.test(digits) ? parseInt(digits, 16) : null;
  };
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]!;
    if (c !== "\\") { out += c; continue; }
    const e = raw[++i];
    if (e === undefined) return null;
    if (e === "x") { const v = hex(i + 1, 2); if (v === null) return null; out += String.fromCharCode(v); i += 2; }
    else if (e === "u") {
      if (raw[i + 1] === "{") {
        const close = raw.indexOf("}", i + 2);
        const v = close < 0 ? null : hex(i + 2, close - i - 2);
        if (v === null || v > 0x10ffff) return null;
        out += String.fromCodePoint(v); i = close;
      } else { const v = hex(i + 1, 4); if (v === null) return null; out += String.fromCharCode(v); i += 4; }
    }
    else if (e === "\n" || e === "\u2028" || e === "\u2029") { /* a line continuation */ }
    else if (e === "\r") { if (raw[i + 1] === "\n") i++; }
    else if (e === "0" && !/[0-9]/.test(raw[i + 1] ?? "")) out += "\0";
    else if (/[1-9]/.test(e)) return null; // legacy octal: not in modules
    else out += ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v" } as Record<string, string>)[e] ?? e;
  }
  return out;
}

/** The module specifiers a JavaScript or TypeScript source names, in order: `import … from "x"`, `import "x"`,
 * `export … from "x"`, `import("x")`, `require("x")` (not `x.require`, but `module.require`), esbuild's `__require("x")`
 * and `createRequire(…)("x")`, never `import type` / `export type`. A specifier is a string (its escapes decoded) or,
 * in a call, a template literal with no substitution. The tokenizer skips comments, strings, template literals (their
 * `${}` parts are code) and regular expressions (told from a division by the token before), so a specifier-shaped text
 * inside one is no site. */
export function moduleSpecifierSites(text: string): SpecifierSite[] {
  const out: SpecifierSite[] = [];
  if (!/\b(?:import|export|require|__require|createRequire)\b/.test(text)) return out;
  const n = text.length;
  let t1: Token | null = null; // the last token
  let t2: Token | null = null;
  let t3: Token | null = null;
  let t4: Token | null = null;
  const braces: boolean[] = []; // open braces: true for a template's `${`
  const parens: (string | null)[] = []; // open parentheses: the callee word before each, if any
  let clause = false; // inside `import …` / `export {…}` / `export *` before its `from "x"`
  let typeOnly = false;
  let afterImport = false; // the last token was a statement's `import`
  let afterExport = false;
  let importType = false; // `import type` seen: a type-only clause unless `type` is the binding's name
  let exportType = false;
  let pending: SpecifierSite | null = null; // `require("x"` / `import("x"`: a site once `)` or `,` follows
  const isPunct = (t: Token | null, v: string): boolean => t !== null && t.kind === "punct" && t.value === v;
  const isWord = (t: Token | null, v: string): boolean => t !== null && t.kind === "word" && t.value === v;
  const member = (t: Token | null): boolean => isPunct(t, ".") || isPunct(t, "?.");
  /** Whether t2 (before a `(`) calls a module loader: `require` (not `x.require`, but `module.require`), `__require`,
   * `import`, or the function a `createRequire(…)` call returned. */
  const loader = (): "import" | "require" | null => {
    if (isWord(t2, "import") && !member(t3)) return "import";
    if (isWord(t2, "__require") && !member(t3)) return "require";
    if (isWord(t2, "require") && (!member(t3) || (isPunct(t3, ".") && isWord(t4, "module")))) return "require";
    if (isPunct(t2, ")") && t2!.closes === "createRequire") return "require";
    return null;
  };
  const push = (tok: Token): void => {
    if (pending !== null) {
      if (isPunct(tok, ")") || isPunct(tok, ",")) out.push(pending);
      pending = null;
    }
    const startsImport = afterImport;
    afterImport = false;
    if (startsImport) {
      if (!(isPunct(tok, "(") || isPunct(tok, ".") || tok.kind === "string")) {
        clause = true;
        typeOnly = false;
        importType = isWord(tok, "type");
      }
    } else if (importType) {
      importType = false;
      if (!isWord(tok, "from") && !isPunct(tok, ",") && !isPunct(tok, "=")) typeOnly = true;
    }
    if (afterExport) {
      afterExport = false;
      if (isPunct(tok, "{") || isPunct(tok, "*")) { clause = true; typeOnly = false; }
      else if (isWord(tok, "type")) exportType = true;
    } else if (exportType) {
      exportType = false;
      if (isPunct(tok, "{") || isPunct(tok, "*")) { clause = true; typeOnly = true; }
    }
    if ((tok.kind === "string" || tok.kind === "template") && tok.value !== null) {
      const site = (kind: "import" | "require"): SpecifierSite => ({ spec: tok.value!, kind, start: tok.start, end: tok.end });
      const calls = isPunct(t1, "(") ? loader() : null;
      if (calls !== null) pending = site(calls);
      else if (tok.kind === "string" && startsImport) out.push(site("import"));
      else if (tok.kind === "string" && clause && isWord(t1, "from")) {
        if (!typeOnly) out.push(site("import"));
        clause = false;
      }
    }
    if ((isWord(tok, "import") || isWord(tok, "export")) && !member(t1)) {
      clause = false;
      if (tok.value === "import") afterImport = true;
      else afterExport = true;
    }
    if (isPunct(tok, ";")) clause = false;
    if (isPunct(tok, "(")) parens.push(t1 !== null && t1.kind === "word" ? t1.value : null);
    else if (isPunct(tok, ")")) tok.closes = parens.pop() ?? null;
    t4 = t3;
    t3 = t2;
    t2 = t1;
    t1 = tok;
  };
  const regexAllowed = (): boolean => {
    if (t1 === null) return true;
    if (t1.kind === "word") return REGEX_AFTER.has(t1.value ?? "");
    if (t1.kind === "punct") return t1.value !== ")" && t1.value !== "]" && t1.value !== "}";
    return false;
  };
  /** A template literal's text from `i` (past its backtick, `whole`, or a `${}`'s close): to its end, or into a `${`. A
   * whole template with no substitution has its text as its value. */
  const template = (i: number, whole: boolean): number => {
    for (let j = i; j < n; j++) {
      const c = text.charCodeAt(j);
      if (c === 92 /* \ */) { j++; continue; }
      if (c === 96 /* ` */) { push({ kind: "template", value: whole ? cooked(text.slice(i, j)) : null, start: i - (whole ? 1 : 0), end: j + 1 }); return j + 1; }
      if (c === 36 /* $ */ && text.charCodeAt(j + 1) === 123 /* { */) {
        braces.push(true);
        push({ kind: "punct", value: "${", start: j, end: j + 2 });
        return j + 2;
      }
    }
    return n;
  };
  const word = (c: number): boolean =>
    (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || c === 36 || c > 127;
  let i = 0;
  if (text.startsWith("#!")) i = text.indexOf("\n") < 0 ? n : text.indexOf("\n");
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 32 || c === 10 || c === 13 || c === 9 || c === 11 || c === 12 || c === 0xa0 || c === 0xfeff || c === 0x2028 || c === 0x2029) { i++; continue; }
    if (c === 47 /* / */) {
      const next = text.charCodeAt(i + 1);
      if (next === 47) { const e = text.indexOf("\n", i); i = e < 0 ? n : e; continue; }
      if (next === 42) { const e = text.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
      if (regexAllowed()) {
        let j = i + 1;
        let inClass = false;
        let end = -1;
        for (; j < n; j++) {
          const r = text.charCodeAt(j);
          if (r === 92) { j++; continue; }
          if (r === 10 || r === 13) break;
          if (inClass) { if (r === 93) inClass = false; }
          else if (r === 91) inClass = true;
          else if (r === 47) { end = j + 1; break; }
        }
        if (end > 0) {
          while (end < n && word(text.charCodeAt(end))) end++;
          push({ kind: "regex", value: "", start: i, end });
          i = end;
          continue;
        }
      }
      push({ kind: "punct", value: "/", start: i, end: i + 1 });
      i++;
      continue;
    }
    if (c === 39 || c === 34 /* ' " */) {
      let j = i + 1;
      let closed = false;
      for (; j < n; j++) {
        const s = text.charCodeAt(j);
        if (s === 92) { j++; continue; }
        if (s === c) { closed = true; break; }
        if (s === 10 || s === 13) break;
      }
      push({ kind: "string", value: closed ? cooked(text.slice(i + 1, j)) : null, start: i, end: closed ? j + 1 : j });
      i = closed ? j + 1 : j;
      continue;
    }
    if (c === 96 /* ` */) { i = template(i + 1, true); continue; }
    if (c === 123 /* { */) { braces.push(false); push({ kind: "punct", value: "{", start: i, end: i + 1 }); i++; continue; }
    if (c === 125 /* } */) {
      if (braces.pop() === true) { i = template(i + 1, false); continue; }
      push({ kind: "punct", value: "}", start: i, end: i + 1 });
      i++;
      continue;
    }
    if (c >= 48 && c <= 57 || (c === 46 && text.charCodeAt(i + 1) >= 48 && text.charCodeAt(i + 1) <= 57)) {
      let j = i + 1;
      while (j < n && (word(text.charCodeAt(j)) || text.charCodeAt(j) === 46)) j++;
      push({ kind: "number", value: text.slice(i, j), start: i, end: j });
      i = j;
      continue;
    }
    if (word(c) || c === 35 /* # */ || c === 92 /* \ */) {
      let j = i + 1;
      while (j < n && (word(text.charCodeAt(j)) || text.charCodeAt(j) === 92)) j++;
      push({ kind: "word", value: text.slice(i, j), start: i, end: j });
      i = j;
      continue;
    }
    if (c === 63 /* ? */ && text.charCodeAt(i + 1) === 46 && !(text.charCodeAt(i + 2) >= 48 && text.charCodeAt(i + 2) <= 57)) {
      push({ kind: "punct", value: "?.", start: i, end: i + 2 });
      i += 2;
      continue;
    }
    push({ kind: "punct", value: text[i]!, start: i, end: i + 1 });
    i++;
  }
  return out;
}
