/* Opt-in intrinsic substitution for unmodified npm packages (docs/intrinsics.md, "Substitutions").
 *
 * A project-owned manifest maps a function of a compiled-in package (package, version range, module file, export or
 * class method) to a replacement, usually a kernel of an intrinsic library. The compiler carries the mechanism only:
 * which functions to replace, and with what, is the project's (or a recipe's) choice.
 *
 * - Resolution: the package is found from the entry, its version must satisfy the entry's range, and the module file
 *   must define the named function. The function keeps its identity, so every caller (import bindings, re-exports,
 *   method dispatch, calls through `any`) reaches the replacement; only its body changes, to a call of the
 *   replacement with the same arguments (a method passes its receiver first). The rewrite is one more step of the
 *   npm-static source rewrites (npm-static.ts), so it applies only to packages compiled into the module.
 * - Body hash: sha256 over the function's token stream (identifiers, literals, operators; no whitespace or comments).
 *   A manifest names the hash it was checked against; a library update that changes the function disables the entry
 *   with a warning, never silently.
 * - Equivalence check: before the build, both functions run under Node on generated inputs (edge values, f32/f64/plain
 *   storage, aliased arguments) and every output must match: the return value, each argument's final contents and any
 *   exception. `exact` compares numbers with Object.is (bit-identical, NaN payloads aside: JavaScript does not expose
 *   them); `relaxed-f32` within a stated number of f32 ulps; `fast-f32` (a fastMath kernel computing in f32 lanes) on
 *   finite inputs, within a stated number of f32 ulps of the largest finite magnitude the call reads or writes, the
 *   error bound of f32 sums of products. A kernel with a SIMD path is checked twice, the second
 *   time with the SIMD library's lane-exact fallback taking the vector path. A mismatch refuses the build. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type ts from "typescript5";
import { isUploadKernelModule, uploadKernelSource, type UploadKernelsEntry } from "./upload-kernels.js";

const require = createRequire(import.meta.url);
let tsModule: typeof ts | undefined;
const typescript = (): typeof ts => tsModule ??= require("typescript5") as typeof ts;

/* ── the manifest ── */

/** An argument shape for the equivalence check: `num`, `int:<n>,<n>…`, `<kinds>[<length>]` with kinds among f32, f64
 * and arr joined by `|` (one is chosen per round), `=<k>` or `=this` (the same object as argument k or the receiver),
 * `record` (a function that records each call: its arguments, a typed array or ArrayBuffer copied as it is at the
 * call; two runs must make the same calls), or an object whose fields are shapes (`{ "queue": { "writeBuffer":
 * "record" } }` for an object whose method is called). */
export type ArgSpec = string | { [field: string]: ArgSpec };
export interface CheckCase { this?: ArgSpec; args: ArgSpec[] }
export interface SubstitutionEntry {
  package: string;
  /** A semver range: `1.42.0`, `~1.42.0`, `^1.42.0`, `>=1.40.0 <2`, `*`, alternatives joined by `||`. */
  version: string;
  /** The module file, relative to the package root (`lib/math/multiply-mat4-into-buffer.js`). */
  module: string;
  /** An exported function's name, or */
  export?: string;
  /** `Class.prototype.method` or `Class.method`. */
  member?: string;
  /** `<module specifier>#<export>`: relative to the manifest's directory, or a package specifier (`scriptw/math3d`). */
  with: string;
  precision?: "exact" | "relaxed-f32" | "fast-f32";
  /** relaxed-f32: the largest difference allowed, in f32 ulps of the larger magnitude; fast-f32: in f32 ulps of the
   * largest finite magnitude among the call's arguments and result. */
  ulps?: number;
  /** `sha256:<hex>` of the original function's tokens. */
  body?: string;
  check?: { cases: CheckCase[]; rounds?: number };
}
/** A class the build leaves out (a renderer's WebGL fallback in a program that only runs on WebGPU): `new` of it throws,
 * and whatever only its members use is not compiled. */
export interface LeaveOutEntry {
  package: string;
  /** A semver range, as a substitution's. */
  version: string;
  /** The module file, relative to the package root. */
  module: string;
  /** A class declared at the module's top level. */
  class: string;
}
export interface IntrinsicsManifest {
  substitutions?: SubstitutionEntry[];
  leaveOut?: LeaveOutEntry[];
  /** Upload kernels (upload-kernels.ts): the packages, or the program, whose upload loops the build finds and lowers. */
  uploadKernels?: UploadKernelsEntry[];
}

/** A substitution the build applies. */
export interface ActiveSubstitution {
  entry: number;
  label: string;
  package: string;
  version: string;
  module: string;
  target: string;
  with: string;
  precision: "exact" | "relaxed-f32" | "fast-f32";
  body: string;
  /** Rounds the equivalence check ran (each case and path). */
  checked: number;
  /** The module file, as a real path with forward slashes. */
  file: string;
  replacementFile: string;
  /** The specifier the rewritten module imports it by: the manifest's package specifier when it resolves through an
   * installed package (so the import reads its `wasmgc` condition as any program import does), else null for a path
   * relative to the module. */
  replacementSpecifier: string | null;
  replacementExport: string;
  method: boolean;
  params: string[];
}
/** A class the build leaves out, with its module file (a real path with forward slashes). */
export interface ActiveLeaveOut extends LeaveOutEntry { file: string }
export interface SubstitutionPlan {
  active: ActiveSubstitution[];
  leftOut: ActiveLeaveOut[];
  warnings: string[];
  errors: { message: string; hint?: string }[];
}

const norm = (p: string): string => p.split("\\").join("/");

/* ── the substitutions this compile applies (the npm-static rewrite reads them) ── */

let current: ActiveSubstitution[] = [];
let currentByFile = new Map<string, ActiveSubstitution[]>();
let leftOut: readonly ActiveLeaveOut[] = [];
export function setIntrinsicSubstitutions(active: readonly ActiveSubstitution[], leave: readonly ActiveLeaveOut[] = []): void {
  leftOut = leave;
  current = [...active];
  currentByFile = new Map();
  for (const s of current) currentByFile.set(s.file, [...currentByFile.get(s.file) ?? [], s]);
}
export function intrinsicSubstitutions(): readonly ActiveSubstitution[] { return current; }
export function classesLeftOut(): readonly ActiveLeaveOut[] { return leftOut; }
/** Whether `file` is the replacement module of an active substitution (a package file's import of it resolves). */
export function isSubstitutionReplacement(file: string): boolean {
  // A generated upload-kernel module stands where a replacement does: a package file imports it (upload-kernels.ts).
  if (isUploadKernelModule(file)) return true;
  if (current.length === 0) return false;
  const f = norm(file);
  return current.some(s => s.replacementFile === f);
}
/** Files the npm-static shadow rewrites (none: no manifest). */
export function hasIntrinsicSubstitutions(): boolean { return current.length > 0 || leftOut.length > 0; }

/** `text` without the members of the classes left out of `file`; every line keeps its number. */
function withoutClasses(file: string, text: string): string {
  const t = typescript(), names = leftOut.filter((e) => e.file === file).map((e) => e.class);
  if (names.length === 0) return text;
  const sf = parse(file, text);
  for (const decl of sf.statements.filter((s): s is ts.ClassDeclaration => t.isClassDeclaration(s) && names.includes(s.name?.text ?? "")).reverse()) {
    const open = text.indexOf("{", decl.heritageClauses?.end ?? decl.name!.end), breaks = text.slice(open, decl.end).replace(/[^\n]/g, "");
    const base = decl.heritageClauses?.some((h) => h.token === t.SyntaxKind.ExtendsKeyword) ? "super(); " : "";
    text = `${text.slice(0, open)}{ constructor() { ${base}throw new Error(${JSON.stringify(`${decl.name!.text} is left out of this build`)}); }${breaks} }${text.slice(decl.end)}`;
  }
  return text;
}

/** The module's text with each substituted function's body replaced by a call of its replacement, or `text` itself.
 * Offsets before and inside the function are kept (the new body is padded to the old one's length and keeps its line
 * breaks); the replacement's import goes at the end of the module. */
export function substituteSource(path: string, text: string): string {
  // Upload kernels first: their offsets are the file's own, and the substitutions below re-parse what they get.
  text = uploadKernelSource(path, text);
  if (!hasIntrinsicSubstitutions()) return text;
  let file: string;
  try { file = norm(realpathSync(path)); } catch { file = norm(path); }
  text = withoutClasses(file, text);
  const subs = currentByFile.get(file);
  if (!subs) return text;
  const sf = parse(file, text);
  const edits: { start: number; end: number; text: string }[] = [];
  let imports = "";
  for (const s of subs) {
    const found = findTarget(sf, s.target);
    if (typeof found === "string" || !found.body) continue; // checked when the plan was made
    const local = `__scriptw_subst_${s.entry}`;
    const call = `{ return ${local}(${[...(s.method ? ["this"] : []), ...s.params].join(", ")}); }`;
    const start = found.body.getStart(sf), end = found.body.end, old = text.slice(start, end);
    const breaks = old.replace(/[^\n]/g, "");
    const pad = end - start - call.length - breaks.length;
    edits.push({ start, end, text: pad >= 0 ? call + breaks + " ".repeat(pad) : call + breaks });
    let spec = s.replacementSpecifier ?? norm(relative(dirname(file), s.replacementFile));
    if (s.replacementSpecifier === null && !spec.startsWith(".")) spec = `./${spec}`;
    imports += `import { ${s.replacementExport} as ${local} } from ${JSON.stringify(spec)};\n`;
  }
  if (edits.length === 0) return text;
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return `${out}${out.endsWith("\n") ? "" : "\n"}${imports}`;
}

/* ── locating and hashing the original ── */

const parse = (file: string, text: string): ts.SourceFile => {
  const t = typescript();
  return t.createSourceFile(file, text, t.ScriptTarget.Latest, true, /\.(c|m)?ts$/.test(file) ? t.ScriptKind.TS : t.ScriptKind.JS);
};

type FunctionLike = ts.FunctionDeclaration | ts.MethodDeclaration;

/** The function `target` names in `sf` (`name` for an export, `Class.prototype.m` or `Class.m` for a method), or why
 * it cannot be substituted. */
function findTarget(sf: ts.SourceFile, target: string): FunctionLike | string {
  const t = typescript();
  const member = /^([A-Za-z_$][\w$]*)\.(prototype\.)?([A-Za-z_$][\w$]*)$/.exec(target);
  if (member) {
    const [, cls, proto, name] = member;
    const decl = sf.statements.find((s): s is ts.ClassDeclaration => t.isClassDeclaration(s) && s.name?.text === cls);
    if (!decl) return `the module declares no class ${cls} at its top level`;
    const m = decl.members.find((x): x is ts.MethodDeclaration => t.isMethodDeclaration(x) && t.isIdentifier(x.name) && x.name.text === name
      && Boolean(x.modifiers?.some(mod => mod.kind === t.SyntaxKind.StaticKeyword)) === !proto);
    return m ?? `class ${cls} has no ${proto ? "" : "static "}method ${name}`;
  }
  // An export: `export function name`, or a top-level function exported by an export list (`export { local as name }`).
  let local = target;
  for (const s of sf.statements) {
    if (!t.isExportDeclaration(s) || !s.exportClause || !t.isNamedExports(s.exportClause)) continue;
    for (const el of s.exportClause.elements) if (el.name.text === target) {
      if (s.moduleSpecifier) return `the module re-exports ${target} from ${(s.moduleSpecifier as ts.StringLiteral).text}: name the module that defines it`;
      local = (el.propertyName ?? el.name).text;
    }
  }
  const fn = sf.statements.find((s): s is ts.FunctionDeclaration => t.isFunctionDeclaration(s) && s.name?.text === local);
  return fn ?? `the module defines no top-level function ${local}`;
}

/** Why `fn` cannot be substituted by a forwarding call, or null. */
function unsupportedShape(fn: FunctionLike): string | null {
  const t = typescript();
  if (!fn.body) return "the function has no body";
  if (fn.asteriskToken) return "a generator cannot be substituted";
  if (fn.modifiers?.some(m => m.kind === t.SyntaxKind.AsyncKeyword)) return "an async function cannot be substituted";
  for (const p of fn.parameters)
    // A default stays where it is: the rewrite keeps the parameter list and forwards the parameters' values.
    if (!t.isIdentifier(p.name) || p.dotDotDotToken) return "every parameter must be a plain name, with or without a default (no rest or destructuring)";
  let usesArguments = false;
  const visit = (n: ts.Node): void => {
    if (usesArguments) return;
    if (t.isIdentifier(n) && n.text === "arguments") { usesArguments = true; return; }
    if (t.isFunctionDeclaration(n) || t.isFunctionExpression(n) || t.isMethodDeclaration(n)) return; // their own `arguments`
    t.forEachChild(n, visit);
  };
  t.forEachChild(fn.body, visit);
  return usesArguments ? "the function reads `arguments`" : null;
}

/** sha256 over the function's tokens, without trivia: a whitespace or comment change keeps the hash. */
export function functionBodyHash(text: string, fn: ts.Node, sf: ts.SourceFile): string {
  const t = typescript();
  const scanner = t.createScanner(t.ScriptTarget.Latest, true, sf.languageVariant, text.slice(fn.getStart(sf), fn.end));
  const tokens: string[] = [];
  for (let k = scanner.scan(); k !== t.SyntaxKind.EndOfFileToken; k = scanner.scan()) {
    // Regular expressions and template continuations scan as `/` and `}` here; their characters still count.
    tokens.push(scanner.getTokenText());
  }
  return `sha256:${createHash("sha256").update(tokens.join("\u0000")).digest("hex")}`;
}

/** The body hash of `target` in a module's text (the value a manifest's `body` names). */
export function bodyHashOf(file: string, text: string, target: string): string | null {
  const sf = parse(file, text);
  const fn = findTarget(sf, target);
  return typeof fn === "string" ? null : functionBodyHash(text, fn, sf);
}

/* ── versions ── */

const triple = (v: string): number[] | null => {
  const m = /^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(?:-[\w.]+)?$/.exec(v.trim());
  if (!m) return null;
  return [Number(m[1]), m[2] === undefined || m[2] === "x" || m[2] === "*" ? -1 : Number(m[2]), m[3] === undefined || m[3] === "x" || m[3] === "*" ? -1 : Number(m[3])];
};
const cmp = (a: number[], b: number[]): number => (a[0]! - b[0]!) || (a[1]! - b[1]!) || (a[2]! - b[2]!);
/** Whether `version` satisfies `range` (the subset of semver ranges manifests use). */
export function versionSatisfies(version: string, range: string): boolean {
  const v = triple(version);
  if (!v || v.includes(-1) || /-/.test(version)) return range.trim() === version.trim();
  return range.split("||").some(set => set.trim().split(/\s+/).filter(Boolean).every(c => {
    if (c === "*" || c === "x") return true;
    const m = /^(\^|~|>=|<=|>|<|=)?(.+)$/.exec(c)!;
    const op = m[1] ?? "", r = triple(m[2]!);
    if (!r) return false;
    const lo = r.map(x => (x < 0 ? 0 : x));
    if (op === "" || op === "=") return r.every((x, i) => x < 0 || x === v[i]);
    if (op === ">=") return cmp(v, lo) >= 0;
    if (op === ">") return cmp(v, lo) > 0;
    if (op === "<") return cmp(v, lo) < 0;
    if (op === "<=") return cmp(v, lo) <= 0;
    if (op === "~") return cmp(v, lo) >= 0 && v[0] === lo[0] && (r[1]! < 0 || v[1] === lo[1]);
    // ^: the leftmost non-zero part stays.
    if (cmp(v, lo) < 0) return false;
    if (lo[0]! > 0 || r[1]! < 0) return v[0] === lo[0];
    if (lo[1]! > 0 || r[2]! < 0) return v[0] === 0 && v[1] === lo[1];
    return v[0] === 0 && v[1] === 0 && v[2] === lo[2];
  }));
}

/* ── resolving the package and the replacement ── */

function packageDir(fromDir: string, name: string): string | null {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return realpathSync(candidate);
    if (dirname(dir) === dir) return null;
  }
}

/** This compiler's own copy of an intrinsic library (`scriptw/<name>`): beside the package's compiler, or in the
 * repository. */
function ownIntrinsic(name: string): string | null {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
  const candidates = [join(root, "intrinsics", `${name}.ts`), join(root, "packages/intrinsics", `${name}.ts`),
    ...(name === "simd" ? [join(root, "packages/simd/simd.intrinsics.ts")] : [])];
  return candidates.find(c => existsSync(c)) ?? null;
}

/** The file a replacement specifier names, read through the `wasmgc` condition as a build reads it, and whether an
 * installed package answered it. */
function resolveReplacement(spec: string, baseDir: string): { file: string; installed: boolean } | null {
  const own = (file: string | null) => (file ? { file, installed: false } : null);
  if (spec.startsWith(".") || isAbsolute(spec)) {
    const file = resolve(baseDir, spec);
    return own(existsSync(file) ? realpathSync(file) : null);
  }
  const m = /^((?:@[^/]+\/)?[^/]+)(\/.*)?$/.exec(spec);
  if (!m) return null;
  const dir = packageDir(baseDir, m[1]!);
  if (dir) {
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { exports?: Record<string, unknown> };
    const target = pkg.exports?.[`.${m[2] ?? ""}`];
    const pick = (x: unknown): string | null => typeof x === "string" ? x : x && typeof x === "object"
      ? pick((x as Record<string, unknown>)["wasmgc"] ?? (x as Record<string, unknown>)["import"] ?? (x as Record<string, unknown>)["default"]) : null;
    const rel = pick(target);
    if (rel && existsSync(join(dir, rel))) return { file: realpathSync(join(dir, rel)), installed: true };
  }
  if (m[1] === "scriptw" && m[2]) return own(ownIntrinsic(m[2].slice(1)));
  return null;
}

/** The kernel library's file as a build reads it (`scriptw/kernel`): through the installed package's `wasmgc`
 * condition, else this compiler's own copy. */
export function kernelLibraryFile(entryPath: string): string | null {
  return resolveReplacement("scriptw/kernel", dirname(resolve(entryPath)))?.file ?? ownIntrinsic("kernel");
}

/** Reads a manifest given as a path or an object (null when it cannot be read: planSubstitutions reports that). */
export function readIntrinsicsManifest(manifest: string | IntrinsicsManifest): IntrinsicsManifest | null {
  if (typeof manifest !== "string") return manifest;
  try { return JSON.parse(readFileSync(resolve(manifest), "utf8")) as IntrinsicsManifest; } catch { return null; }
}

/* ── the plan ── */

/** Reads the manifest (a path or an object), resolves every entry against the program's installed packages, checks
 * each body hash and runs the equivalence check. `compiled` names the packages compiled into the module: an entry for
 * another package does nothing and warns. */
export async function planSubstitutions(manifest: string | IntrinsicsManifest, entryPath: string, compiled: readonly string[],
  options: { strictMath?: boolean } = {}): Promise<SubstitutionPlan> {
  const plan: SubstitutionPlan = { active: [], leftOut: [], warnings: [], errors: [] };
  let data: IntrinsicsManifest, baseDir: string, where: string;
  if (typeof manifest === "string") {
    const file = resolve(manifest);
    where = file;
    baseDir = dirname(file);
    try { data = JSON.parse(readFileSync(file, "utf8")) as IntrinsicsManifest; } catch (e) {
      plan.errors.push({ message: `intrinsics: cannot read the manifest ${file}: ${(e as Error).message}` });
      return plan;
    }
  } else { data = manifest; baseDir = dirname(resolve(entryPath)); where = "the intrinsics option"; }
  if (!data || ![data.substitutions, data.uploadKernels, data.leaveOut].some(Array.isArray)) {
    plan.errors.push({ message: `intrinsics: ${where} has no "substitutions", "uploadKernels" or "leaveOut" array` });
    return plan;
  }
  for (const [index, e] of (data.leaveOut ?? []).entries()) {
    const label = `leaveOut[${index}] (${e.package} ${e.module} ${e.class})`;
    const refuse = (message: string) => plan.errors.push({ message: `intrinsics ${label}: ${message}`, hint: `manifest: ${where}` });
    const keep = (message: string) => plan.warnings.push(`intrinsics ${label}: ${message}; the class stays`);
    if ([e.package, e.version, e.module, e.class].some((x) => typeof x !== "string")) { refuse("an entry needs package, version, module and class"); continue; }
    if (!compiled.includes(e.package)) { keep(`${e.package} is not compiled into the module (--compile-packages)`); continue; }
    const pkgDir = packageDir(dirname(resolve(entryPath)), e.package);
    if (!pkgDir) { keep(`${e.package} is not installed`); continue; }
    const version = (JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")) as { version?: string }).version ?? "";
    if (!versionSatisfies(version, e.version)) { keep(`the installed version ${version} is outside ${e.version}`); continue; }
    const file = join(pkgDir, e.module);
    if (!existsSync(file)) { refuse(`${e.module} does not exist in ${e.package}@${version}`); continue; }
    const t = typescript();
    if (!parse(file, readFileSync(file, "utf8")).statements.some((s) => t.isClassDeclaration(s) && s.name?.text === e.class)) { refuse(`the module declares no class ${e.class} at its top level`); continue; }
    plan.leftOut.push({ ...e, file: norm(realpathSync(file)) });
  }
  for (const [index, e] of (data.substitutions ?? []).entries()) {
    const target = e.export ?? e.member;
    const label = `substitutions[${index}] (${e.package} ${e.module} ${target ?? "?"})`;
    const refuse = (message: string, hint?: string) => plan.errors.push({ message: `intrinsics ${label}: ${message}`, hint: hint ?? `manifest: ${where}` });
    const disable = (message: string) => plan.warnings.push(`intrinsics ${label}: ${message}; the library's own function is compiled`);
    if (typeof e.package !== "string" || typeof e.version !== "string" || typeof e.module !== "string" || typeof e.with !== "string" || (e.export === undefined) === (e.member === undefined)) {
      refuse("an entry needs package, version, module, with, and one of export or member"); continue;
    }
    const precision = e.precision ?? "exact";
    if (precision !== "exact" && precision !== "relaxed-f32" && precision !== "fast-f32") { refuse(`precision must be "exact", "relaxed-f32" or "fast-f32"`); continue; }
    if (precision !== "exact" && options.strictMath) { refuse(`a ${precision} substitution is refused under math=strict`); continue; }
    if (precision !== "exact" && !(typeof e.ulps === "number" && e.ulps >= 0)) { refuse(`a ${precision} substitution states its bound in ulps`); continue; }
    if (!compiled.includes(e.package)) { disable(`${e.package} is not compiled into the module (--compile-packages)`); continue; }
    const pkgDir = packageDir(dirname(resolve(entryPath)), e.package);
    if (!pkgDir) { disable(`${e.package} is not installed`); continue; }
    const version = (JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")) as { version?: string }).version ?? "";
    if (!versionSatisfies(version, e.version)) { disable(`the installed version ${version} is outside ${e.version}`); continue; }
    const file = join(pkgDir, e.module);
    if (!existsSync(file)) { refuse(`${e.module} does not exist in ${e.package}@${version}`); continue; }
    const text = readFileSync(file, "utf8");
    const sf = parse(file, text);
    const fn = findTarget(sf, target!);
    if (typeof fn === "string") { refuse(fn); continue; }
    const shape = unsupportedShape(fn);
    if (shape) { refuse(shape); continue; }
    const hash = functionBodyHash(text, fn, sf);
    if (e.body === undefined) { disable(`no body hash: add "body": "${hash}" once the function is checked`); continue; }
    if (e.body !== hash) { disable(`${e.package}@${version} changed the function (body ${hash}, the manifest names ${e.body})`); continue; }
    const hashAt = e.with.lastIndexOf("#");
    if (hashAt <= 0) { refuse(`with must be "<module>#<export>"`); continue; }
    const replacement = resolveReplacement(e.with.slice(0, hashAt), baseDir);
    // The rewritten module must reach the same file by the bare specifier from where it sits.
    const viaPackage = replacement?.installed === true && resolveReplacement(e.with.slice(0, hashAt), dirname(file))?.file === replacement.file;
    const replacementFile = replacement?.file;
    if (!replacementFile) { refuse(`cannot resolve ${e.with.slice(0, hashAt)} from ${baseDir}`); continue; }
    if (!e.check || !Array.isArray(e.check.cases) || e.check.cases.length === 0) { refuse("an entry needs check.cases, the inputs the equivalence check runs"); continue; }
    const method = e.member !== undefined;
    const active: ActiveSubstitution = {
      entry: index, label, package: e.package, version, module: e.module, target: target!, with: e.with, precision, body: hash, checked: 0,
      file: norm(realpathSync(file)), replacementFile: norm(replacementFile), replacementSpecifier: viaPackage ? e.with.slice(0, hashAt) : null, replacementExport: e.with.slice(hashAt + 1), method,
      params: fn.parameters.map(p => (p.name as ts.Identifier).text),
    };
    const verdict = await checkEquivalence(active, e, method ? (e.member!.includes(".prototype.") ? "prototype" : "static") : "export");
    if (typeof verdict === "string") { refuse(verdict, `fix the replacement or remove the entry (manifest: ${where})`); continue; }
    active.checked = verdict;
    plan.active.push(active);
  }
  return plan;
}

/* ── the equivalence check ── */

/** Node's form of a module: a TypeScript file inside node_modules (which Node does not strip) as its .mjs sibling. */
function nodeForm(file: string): string {
  if (/\.ts$/.test(file) && /[\\/]node_modules[\\/]/.test(file)) {
    const mjs = file.replace(/\.ts$/, ".mjs");
    if (existsSync(mjs)) return mjs;
  }
  return file;
}

/** import() for the check, without Node's notice that a TypeScript module outside a `"type": "module"` package was
 * reparsed as ESM (the repository's own intrinsic sources sit in such directories). */
async function quietImport(file: string): Promise<Record<string, unknown>> {
  const emit = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const code = typeof rest[0] === "object" && rest[0] !== null ? (rest[0] as { code?: string }).code : rest[1];
    if (code === "MODULE_TYPELESS_PACKAGE_JSON") return;
    (emit as (...a: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try { return await import(pathToFileURL(nodeForm(file)).href) as Record<string, unknown>; } finally { process.emitWarning = emit; }
}

/** The SIMD library instances a replacement may use, whose `v128.available` the check turns on for the vector path. */
async function simdLibraries(replacementFile: string): Promise<{ v128: { available: () => boolean } }[]> {
  const files = new Set<string>();
  const own = ownIntrinsic("simd");
  if (own) { files.add(own); files.add(own.replace(/\.ts$/, ".mjs")); }
  try { files.add(createRequire(replacementFile).resolve("scriptw/simd")); } catch { /* not installed beside it */ }
  for (const dir of [dirname(replacementFile)]) for (const f of ["simd.ts", "simd.mjs", "../simd/simd.intrinsics.ts"]) files.add(resolve(dir, f));
  const out: { v128: { available: () => boolean } }[] = [];
  for (const f of files) {
    if (!existsSync(f)) continue;
    try {
      const m = await quietImport(f) as { v128?: { available?: () => boolean } };
      if (m.v128 && typeof m.v128.available === "function") out.push(m as { v128: { available: () => boolean } });
    } catch { /* not loadable here: the replacement cannot have used it either */ }
  }
  return out;
}

const EDGES = [0, -0, 1, -1, 0.5, -2, 3, NaN, Infinity, -Infinity, 5e-324, -5e-324, 2.2250738585072014e-308, 1e-310,
  1.401298464324817e-45, 1.1754943508222875e-38, 3.4028234663852886e38, 2 ** 100, 2 ** -100, -(2 ** 100), 1e308, 0.1, 1 / 3];
/** The edge values a fast-f32 kernel is checked on: finite, and whose products stay normal f32 numbers (a fast kernel
 * computes in f32 lanes, so overflow, underflow and non-finite inputs are where it is allowed to differ). */
const FINITE_EDGES = [0, -0, 1, -1, 0.5, -2, 3, 0.1, 1 / 3, 1024, -1 / 1024];

/** A deterministic generator (xorshift32). */
function rng(seed: number): () => number {
  let s = seed | 0 || 0x9e3779b9;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

type Inputs = { self: unknown; args: unknown[] };

/** The `record` shape: a function keeping a copy of each call's arguments. */
const RECORDED = Symbol("recorded calls");
type Recorder = ((...a: unknown[]) => void) & { [RECORDED]: unknown[][] };
function recorder(): Recorder {
  const calls: unknown[][] = [];
  const snapshot = (v: unknown): unknown => (v instanceof ArrayBuffer ? new Uint8Array(v.slice(0)) : ArrayBuffer.isView(v) ? new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) : v);
  const f = ((...a: unknown[]) => { calls.push(a.map(snapshot)); }) as Recorder;
  f[RECORDED] = calls;
  return f;
}
const isRecorder = (v: unknown): v is Recorder => typeof v === "function" && RECORDED in v;

function generate(c: CheckCase, seed: number, edgeRate: number, finite = false): Inputs {
  const r = rng(seed);
  const edges = finite ? FINITE_EDGES : EDGES;
  const num = (): number => {
    if (r() < edgeRate) return edges[Math.floor(r() * edges.length)]!;
    const k = r();
    if (k < 0.2) return Math.floor(r() * 9) - 4;
    return (r() < 0.5 ? -1 : 1) * r() * 2 ** (Math.floor(r() * 16) - 8);
  };
  const refs: { self?: unknown; args: unknown[] } = { args: [] };
  const build = (spec: ArgSpec): unknown => {
    if (typeof spec !== "string") {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(spec)) o[k] = build(v);
      return o;
    }
    if (spec === "num") return num();
    if (spec === "record") return recorder();
    if (spec === "undefined") return undefined;
    if (spec === "null") return null;
    if (spec === "=this") return refs.self;
    if (/^=\d+$/.test(spec)) return refs.args[Number(spec.slice(1))];
    const ints = /^int:(.+)$/.exec(spec);
    if (ints) { const xs = ints[1]!.split(",").map(Number); return xs[Math.floor(r() * xs.length)]; }
    const arr = /^((?:f32|f64|arr)(?:\|(?:f32|f64|arr))*)\[(\d+)\]$/.exec(spec);
    if (arr) {
      const kinds = arr[1]!.split("|"), kind = kinds[Math.floor(r() * kinds.length)]!, n = Number(arr[2]);
      const out = kind === "f32" ? new Float32Array(n) : kind === "f64" ? new Float64Array(n) : new Array<number>(n).fill(0);
      for (let i = 0; i < n; i++) out[i] = num();
      return out;
    }
    throw new Error(`unknown check shape ${JSON.stringify(spec)}`);
  };
  if (c.this !== undefined) refs.self = build(c.this);
  for (const a of c.args) refs.args.push(build(a));
  return { self: refs.self, args: refs.args };
}

const ULP_F32 = (x: number): number => {
  const a = Math.abs(x);
  if (a < 1.1754943508222875e-38) return 1.401298464324817e-45;
  return 2 ** (Math.floor(Math.log2(a)) - 23);
};

/** Where two runs' observable states first differ, or null. Objects correspond by position in the inputs. */
function difference(a: Inputs & { out: Outcome }, b: Inputs & { out: Outcome }, ulps: number | null, fast = false): string | null {
  // fast-f32: every number against the largest finite magnitude either run's state holds (an f32 sum of products errs
  // by ulps of its largest term, not of its result).
  let scale = 0;
  if (fast) {
    const seen = new Set<unknown>();
    const largest = (v: unknown): void => {
      if (typeof v === "number") { if (Number.isFinite(v)) scale = Math.max(scale, Math.abs(v)); return; }
      if (v === null || typeof v !== "object" || seen.has(v)) return;
      seen.add(v);
      if (ArrayBuffer.isView(v) && !(v instanceof DataView)) { for (const x of Array.from(v as unknown as ArrayLike<number>)) largest(x); return; }
      for (const x of Object.values(v)) largest(x);
    };
    for (const st of [a, b]) { largest(st.self); st.args.forEach(largest); largest(st.out.value); }
  }
  const same = (x: number, y: number): boolean => Object.is(x, y) || (ulps !== null && x === x && y === y && Number.isFinite(x) && Number.isFinite(y)
    && Math.abs(x - y) <= ulps * ULP_F32(Math.max(Math.abs(x), Math.abs(y), scale)));
  const seenA = new Map<unknown, unknown>();
  const walk = (x: unknown, y: unknown, path: string): string | null => {
    if (typeof x === "number" && typeof y === "number") return same(x, y) ? null : `${path}: original ${Object.is(x, -0) ? "-0" : x}, substitute ${Object.is(y, -0) ? "-0" : y}`;
    if (isRecorder(x) && isRecorder(y)) {
      const cx = x[RECORDED], cy = y[RECORDED];
      if (cx.length !== cy.length) return `${path}: called ${cx.length} times by the original, ${cy.length} by the substitute`;
      for (let k = 0; k < cx.length; k++) { const d = walk(cx[k], cy[k], `${path} call ${k}`); if (d) return d; }
      return null;
    }
    if (x === null || y === null || typeof x !== "object" || typeof y !== "object") return Object.is(x, y) ? null : `${path}: original ${String(x)}, substitute ${String(y)}`;
    if (seenA.has(x)) return seenA.get(x) === y ? null : `${path}: the objects differ in identity`;
    seenA.set(x, y);
    if (Object.getPrototypeOf(x) !== Object.getPrototypeOf(y)) return `${path}: different kinds of object`;
    const kx = Object.keys(x), ky = Object.keys(y);
    if (kx.length !== ky.length) return `${path}: ${kx.length} keys against ${ky.length}`;
    for (const k of kx) { const d = walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${path}[${k}]`); if (d) return d; }
    return null;
  };
  if (a.out.threw !== b.out.threw) return a.out.threw ? `the original throws (${a.out.error}) and the substitute does not` : `the substitute throws (${b.out.error})`;
  if (a.out.threw) return a.out.error === b.out.error ? null : `the original throws ${a.out.error}, the substitute ${b.out.error}`;
  return walk(a.self, b.self, "this") ?? a.args.map((x, i) => walk(x, b.args[i], `argument ${i}`)).find(d => d !== null) ?? walk(a.out.value, b.out.value, "the result");
}

type Outcome = { threw: boolean; value?: unknown; error?: string };
const run = (f: () => unknown): Outcome => {
  try { return { threw: false, value: f() }; } catch (e) { return { threw: true, error: e instanceof Error ? `${e.constructor.name}: ${e.message}` : String(e) }; }
};

/** Rounds run, or the first difference. */
async function checkEquivalence(s: ActiveSubstitution, e: SubstitutionEntry, kind: "export" | "prototype" | "static"): Promise<number | string> {
  let original: (...a: unknown[]) => unknown, replacement: (...a: unknown[]) => unknown;
  try {
    const mod = await import(pathToFileURL(s.file).href) as Record<string, unknown>;
    if (kind === "export") original = mod[s.target] as typeof original;
    else {
      const [cls, , name] = s.target.split(/\.(prototype\.)?/).filter(x => x !== undefined) as string[];
      const ctor = (mod[cls!] ?? Object.values(mod).find(v => typeof v === "function" && (v as { name?: string }).name === cls)) as Record<string, unknown> | undefined;
      const method = name ?? s.target.split(".").pop()!;
      original = (kind === "prototype" ? (ctor?.["prototype"] as Record<string, unknown> | undefined)?.[method] : ctor?.[method]) as typeof original;
      if (typeof original !== "function") return `the check needs class ${cls} exported by ${s.module} (it calls the method under Node)`;
    }
    if (typeof original !== "function") return `${s.module} exports no function ${s.target} under Node`;
  } catch (err) { return `cannot load ${s.module} under Node for the check: ${(err as Error).message}`; }
  try {
    const mod = await quietImport(s.replacementFile);
    replacement = mod[s.replacementExport] as typeof replacement;
    if (typeof replacement !== "function") return `${s.with} is not a function`;
  } catch (err) { return `cannot load ${s.replacementFile} under Node for the check: ${(err as Error).message}`; }
  const libs = await simdLibraries(s.replacementFile);
  const ulps = s.precision !== "exact" ? e.ulps! : null, fast = s.precision === "fast-f32";
  const rounds = Math.max(1, e.check!.rounds ?? 64);
  let count = 0;
  const paths = libs.length ? [false, true] : [false];
  for (const vector of paths) {
    const saved = libs.map(l => l.v128.available);
    if (vector) for (const l of libs) l.v128.available = () => true;
    try {
      for (const [ci, c] of e.check!.cases.entries()) {
        for (let round = 0; round < rounds; round++) {
          const seed = (s.entry + 1) * 7919 + ci * 104729 + round * 31 + 1;
          const edgeRate = [0, 0.1, 0.3, 1][round % 4]!;
          let a: Inputs, b: Inputs;
          try { a = generate(c, seed, edgeRate, fast); b = generate(c, seed, edgeRate, fast); } catch (err) { return (err as Error).message; }
          const outA = run(() => original.apply(a.self, a.args));
          const outB = run(() => (s.method ? replacement(b.self, ...b.args) : replacement(...b.args)));
          const d = difference({ ...a, out: outA }, { ...b, out: outB }, ulps, fast);
          if (d) return `the substitute differs from the original${vector ? " on its SIMD path" : ""} (case ${ci}, round ${round}): ${d}`;
          count++;
        }
      }
    } finally {
      libs.forEach((l, i) => { l.v128.available = saved[i]!; });
    }
  }
  return count;
}
