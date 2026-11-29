/* Upload kernels (docs/intrinsics.md, "Upload kernels"): loops whose output only feeds a GPU upload, found and lowered
 * to the kernel lane by the compiler, opt-in through an intrinsics manifest's `uploadKernels` entries.
 *
 * Much of a frame's CPU work in a renderer ends in `queue.writeBuffer`: the CPU fills an array, and the array is copied
 * to a GPU buffer. Where the analysis proves that the array exists only to be uploaded, the loop can run on the GPU
 * and write straight into the buffer the upload would have filled. Its inputs stay on the device between frames, and
 * nothing comes back to the CPU.
 *
 * - Sites: each `<device>.queue.writeBuffer(buffer, offset, a.buffer, a.byteOffset, size)` in the scanned modules.
 * - The producer: the `for (let i = 0; i < n; i++)` loop right before the upload, writing `a` at `k * i + c` for
 *   every c in [0, k) and nothing else, with `size` = n × 4k bytes. Its body is const locals, constant-trip inner
 *   loops (unrolled) and stores whose values are copies of input elements, literals, or sums and differences of input
 *   elements and loop-invariant numbers. f64 values (Float64Array elements, JavaScript numbers) go to the GPU as f32
 *   pairs (hi = fround(x), lo = fround(x - hi)), and a sum is (Σ hi) + (Σ lo) in f32: relaxed. A loop of copies only
 *   is exact.
 * - The output is scratch: `a` is a local, or a field that every function of the scanned code only allocates, writes
 *   element by element and uploads right after a loop that writes all of it. No CPU code reads it, so a frame whose
 *   loop ran on the GPU leaves nothing stale behind.
 * - The inputs are versioned: the function returns early when one of its parameters equals `O.v` (the library's own
 *   promise that nothing it uploads changed), every input is a field of O, and every write to those fields anywhere in
 *   the scanned code (element stores, mutating methods, passing the array to a call) is in a function that assigns
 *   `.v` on the same object, directly or through the functions it calls with it. An input array that escapes (is
 *   returned, or stored anywhere else) refuses the site. The inputs are then uploaded only when `O.v` changes.
 *
 * The scan covers the packages the manifest names and the program's own modules (always read for writes to those
 * fields, even when the program is not itself scanned for sites). Code outside them writing a library's private arrays
 * is outside the proof.
 *
 * The lowering keeps the library's code as the CPU lane: the loop and its upload are wrapped in `if (!run(...)) { … }`,
 * where `run` is a generated module (a kernel of the kernel library, the residents mirroring the inputs, and a device
 * copy of the output into the upload's buffer). `run` answers false on the CPU lane, before the device is known, or
 * when the arrays are not of the kinds the build saw, and the library's own loop runs. The rewrite is one more step of
 * the npm-static source rewrites, so the package on disk is unchanged, and the line structure is kept. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, relative, resolve } from "node:path";
import type ts from "typescript5";

const require = createRequire(import.meta.url);
let tsModule: typeof ts | undefined;
const typescript = (): typeof ts => tsModule ??= require("typescript5") as typeof ts;
const norm = (p: string): string => p.split("\\").join("/");

/* ── the manifest entry and the report ── */

export interface UploadKernelsEntry {
  /** A package compiled into the module (`--compile-packages`), or */
  package?: string;
  /** with `package`: a semver range the installed version must satisfy (the substitutions' syntax). */
  version?: string;
  /** the program's own modules: the entry and the modules it reaches by relative imports. */
  program?: boolean;
  /** `report` (the default): find and judge the sites; `lower`: also lower the sites that qualify. */
  mode?: "report" | "lower";
}

export type ElemKind = "f32" | "f64" | "u32" | "i32" | "u8" | "u8c" | "u16" | "i8" | "i16" | "f16" | "i64" | "u64";
const CTORS: Record<string, ElemKind> = {
  Float32Array: "f32", Float64Array: "f64", Uint32Array: "u32", Int32Array: "i32", Uint8Array: "u8", Uint8ClampedArray: "u8c",
  Uint16Array: "u16", Int8Array: "i8", Int16Array: "i16", Float16Array: "f16", BigInt64Array: "i64", BigUint64Array: "u64",
};
const CTOR_OF: Record<string, string> = Object.fromEntries(Object.entries(CTORS).map(([k, v]) => [v, k]));

export interface UploadSite {
  scope: string;
  file: string;
  line: number;
  column: number;
  /** The enclosing function's name, when it has one. */
  function: string | null;
  /** The sink as written (`device.queue.writeBuffer`). */
  sink: string;
  /** `lowered`: the build runs it on the kernel lane; `lowerable`: it qualifies (report mode); `refused`. */
  verdict: "lowered" | "lowerable" | "refused";
  /** Refused: the first condition that failed. */
  reason?: string;
  kernel?: string;
  precision?: "exact" | "relaxed";
  /** The uploaded bytes per loop iteration (each run uploads n times this on the CPU lane). */
  recordBytes?: number;
  inputs?: { name: string; field: string; kind: ElemKind }[];
  scalars?: string[];
  /** `O.v`: the version that gates the inputs' uploads. */
  version?: string;
  /** The generated module (lowered sites). */
  module?: string;
}

export interface UploadKernelsReport { sites: UploadSite[]; warnings: string[] }

/* ── parsing ── */

interface Parsed { file: string; scope: string; sites: boolean; text: string; sf: ts.SourceFile }
interface Fn {
  node: ts.FunctionLikeDeclaration;
  name: string | null;
  params: string[];
  parsed: Parsed;
  awaits: boolean;
}

const parse = (file: string, text: string): ts.SourceFile => {
  const t = typescript();
  const ext = extname(file).toLowerCase();
  const kind = ext === ".ts" || ext === ".mts" || ext === ".cts" ? t.ScriptKind.TS : ext === ".tsx" ? t.ScriptKind.TSX : t.ScriptKind.JS;
  return t.createSourceFile(file, text, t.ScriptTarget.Latest, true, kind);
};

const isFunctionLike = (n: ts.Node): n is ts.FunctionLikeDeclaration => {
  const t = typescript();
  return t.isFunctionDeclaration(n) || t.isFunctionExpression(n) || t.isArrowFunction(n) || t.isMethodDeclaration(n) || t.isConstructorDeclaration(n) || t.isGetAccessorDeclaration(n) || t.isSetAccessorDeclaration(n);
};

function fnName(n: ts.FunctionLikeDeclaration): string | null {
  const t = typescript();
  if (n.name && (t.isIdentifier(n.name) || t.isPrivateIdentifier(n.name))) return n.name.text;
  const p = n.parent;
  if (p && t.isVariableDeclaration(p) && t.isIdentifier(p.name)) return p.name.text;
  if (p && t.isPropertyAssignment(p) && (t.isIdentifier(p.name) || t.isStringLiteral(p.name))) return p.name.text;
  return null;
}

/** Visits the nodes of `fn`'s body that belong to it (not to nested functions). */
function walkOwn(fn: ts.FunctionLikeDeclaration, visit: (n: ts.Node) => void): void {
  const t = typescript();
  const go = (n: ts.Node): void => {
    visit(n);
    t.forEachChild(n, (c) => { if (!isFunctionLike(c)) go(c); });
  };
  if (fn.body) go(fn.body);
}

/** An expression's text with whitespace, parentheses around the whole and comments removed. */
const textOf = (n: ts.Node, sf: ts.SourceFile): string => {
  const t = typescript();
  let e: ts.Node = n;
  while (t.isParenthesizedExpression(e)) e = e.expression;
  // Spaces only between words (`new Uint32Array(n)`), none around punctuation (`count*64`), so equal code compares equal.
  return e.getText(sf).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "").replace(/\s+/g, " ").replace(/ ?([^\w$ ]) ?/g, "$1").trim();
};

/** `a.b.c` chains of identifiers (and `this`), the only owner and scalar expressions the analysis reasons about. */
function isPath(e: ts.Expression): boolean {
  const t = typescript();
  if (t.isIdentifier(e) || e.kind === t.SyntaxKind.ThisKeyword) return true;
  return t.isPropertyAccessExpression(e) && t.isIdentifier(e.name) && isPath(e.expression);
}

const unparen = (e: ts.Expression): ts.Expression => {
  const t = typescript();
  while (t.isParenthesizedExpression(e)) e = e.expression;
  return e;
};

/* ── facts over the whole scanned code ── */

type UseKind = "assign" | "alias" | "elemWrite" | "elemRead" | "mutate" | "method" | "prop" | "sinkData" | "copyArg" | "arg" | "escape" | "test";
interface Use { kind: UseKind; field: string; owner: string; fn: Fn | null; parsed: Parsed; node: ts.Node; detail?: string }

const MUTATORS = new Set(["set", "fill", "copyWithin", "sort", "reverse"]);
/** Methods that read a typed array and return something else (anything else, `subarray` first, may hand out a view). */
const READERS = new Set(["slice", "indexOf", "lastIndexOf", "includes", "at", "join", "toString", "toLocaleString", "every", "some", "find", "findIndex", "findLast", "findLastIndex", "reduce", "reduceRight", "values", "keys", "entries", "toSorted", "toReversed", "with"]);
const HARMLESS_PROPS = new Set(["length", "byteLength", "byteOffset", "BYTES_PER_ELEMENT"]);

interface Call { callee: string; args: string[]; fn: Fn | null; parsed: Parsed; node: ts.CallExpression }
interface Occurrence { kind: UseKind | "view"; detail?: string; call?: ts.CallExpression; arg?: number; view?: ts.Expression }

class Facts {
  readonly ctorAliases = new Map<string, ElemKind | null>();
  /** Per field: the kinds it is allocated with (`unknown` when assigned anything else). */
  readonly fieldKinds = new Map<string, Set<ElemKind | "unknown">>();
  readonly uses = new Map<string, Use[]>();
  readonly fns: Fn[] = [];
  readonly fnByNode = new Map<ts.Node, Fn>();
  readonly byName = new Map<string, Fn[]>();
  /** Per function: owners (text) whose fields it assigns, as `owner.field`. */
  readonly assigns = new Map<Fn, Set<string>>();
  /** Per function: (parameter index, field) pairs it assigns, directly or through calls. */
  private paramBumps = new Map<Fn, Set<string>>();
  /** Calls by an identifier callee: per calling function, and by callee name. */
  private calls = new Map<Fn, Call[]>();
  private callsByName = new Map<string, Call[]>();
  /** Function names referenced other than as a callee (passed or stored: callers the scan cannot see), per file. */
  private valueRefs = new Map<string, Set<string>>();
  private readOnlyMemo = new Map<string, boolean>();

  constructor(readonly files: Parsed[]) {
    const t = typescript();
    for (const p of files) {
      // Typed-array constructor aliases at module level (`var F32 = Float32Array`), by name across the files.
      for (const st of p.sf.statements) {
        if (!t.isVariableStatement(st)) continue;
        for (const d of st.declarationList.declarations) {
          if (t.isIdentifier(d.name) && d.initializer && t.isIdentifier(d.initializer) && CTORS[d.initializer.text]) {
            const k = CTORS[d.initializer.text]!;
            const prev = this.ctorAliases.get(d.name.text);
            this.ctorAliases.set(d.name.text, prev === undefined || prev === k ? k : null);
          }
        }
      }
      const visit = (n: ts.Node): void => {
        if (isFunctionLike(n) && n.body) {
          const fn: Fn = { node: n, name: fnName(n), params: n.parameters.map((q) => (t.isIdentifier(q.name) ? q.name.text : "")), parsed: p, awaits: false };
          this.fns.push(fn);
          this.fnByNode.set(n, fn);
          if (fn.name) this.byName.set(fn.name, [...this.byName.get(fn.name) ?? [], fn]);
        }
        t.forEachChild(n, visit);
      };
      visit(p.sf);
    }
    for (const p of files) this.collectCalls(p);
    for (const fn of this.fns) this.collectAssigns(fn);
    this.solveBumps();
    for (const p of files) this.collectUses(p);
  }

  ctorKind(e: ts.Expression): ElemKind | null {
    const t = typescript();
    e = unparen(e);
    if (!t.isNewExpression(e) || !t.isIdentifier(e.expression)) return null;
    return CTORS[e.expression.text] ?? this.ctorAliases.get(e.expression.text) ?? null;
  }

  enclosing(n: ts.Node): Fn | null {
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) if (isFunctionLike(p)) return this.fnByNode.get(p) ?? null;
    return null;
  }

  /** The functions a call by `name` from `file` may reach: the file's own of that name, else those of other files. */
  resolve(name: string, file: string): Fn[] {
    const defs = this.byName.get(name) ?? [];
    const own = defs.filter((d) => d.parsed.file === file);
    return own.length ? own : defs;
  }

  private addUse(u: Use): void { this.uses.set(u.field, [...this.uses.get(u.field) ?? [], u]); }

  private kindOfRhs(rhs: ts.Expression, fn: Fn | null): ElemKind | "unknown" | null {
    const t = typescript();
    rhs = unparen(rhs);
    const k = this.ctorKind(rhs);
    if (k) return k;
    if (rhs.kind === t.SyntaxKind.NullKeyword || (t.isIdentifier(rhs) && rhs.text === "undefined")) return null;
    // A local of the same function: `const next = new F32(n); …; system._anchor = next;`
    if (t.isIdentifier(rhs) && fn) {
      let found: ElemKind | "unknown" | null = "unknown";
      walkOwn(fn.node, (x) => {
        if (t.isVariableDeclaration(x) && t.isIdentifier(x.name) && x.name.text === rhs.text && x.initializer) found = this.ctorKind(x.initializer) ?? "unknown";
      });
      return found;
    }
    return "unknown";
  }

  /** What one occurrence of an array does there (`E.F`, an alias of it, a view of it, or a parameter holding it). */
  private occurrence(node: ts.Expression, sf: ts.SourceFile): Occurrence {
    const t = typescript();
    let at: ts.Node = node;
    while (t.isParenthesizedExpression(at.parent)) at = at.parent;
    const parent = at.parent;
    if (t.isElementAccessExpression(parent) && parent.expression === at) {
      let e: ts.Node = parent;
      while (t.isParenthesizedExpression(e.parent)) e = e.parent;
      const g = e.parent;
      const assigned = (t.isBinaryExpression(g) && g.left === e && g.operatorToken.kind >= t.SyntaxKind.FirstAssignment && g.operatorToken.kind <= t.SyntaxKind.LastAssignment)
        || ((t.isPrefixUnaryExpression(g) || t.isPostfixUnaryExpression(g)) && (g.operator === t.SyntaxKind.PlusPlusToken || g.operator === t.SyntaxKind.MinusMinusToken));
      return { kind: assigned ? "elemWrite" : "elemRead" };
    }
    if (t.isPropertyAccessExpression(parent) && parent.expression === at) {
      const name = parent.name.text;
      const call = parent.parent;
      if (t.isCallExpression(call) && call.expression === parent) {
        // A view of the array: what is done with the view is done to the array.
        if (name === "subarray") return { kind: "view", view: call };
        return { kind: MUTATORS.has(name) ? "mutate" : READERS.has(name) ? "method" : "escape", detail: `.${name}()` };
      }
      if (name === "buffer") {
        const c = parent.parent;
        if (t.isCallExpression(c) && t.isPropertyAccessExpression(c.expression) && c.expression.name.text === "writeBuffer" && c.arguments[2] === parent) return { kind: "sinkData" };
        return { kind: "escape", detail: ".buffer" };
      }
      if (HARMLESS_PROPS.has(name)) return { kind: "prop", detail: name };
      return { kind: "escape", detail: `.${name}` };
    }
    if (t.isCallExpression(parent) || t.isNewExpression(parent)) {
      if (parent.expression === at) return { kind: "escape", detail: "called" };
      const callee = parent.expression;
      // A copy into another array reads its argument: `new F32(a)`, `b.set(a)`.
      if (t.isNewExpression(parent) || (t.isPropertyAccessExpression(callee) && callee.name.text === "set" && parent.arguments?.[0] === at)) return { kind: "copyArg" };
      return { kind: "arg", detail: textOf(callee, sf), call: parent as ts.CallExpression, arg: (parent.arguments ?? []).indexOf(at as ts.Expression) };
    }
    if (t.isBinaryExpression(parent)) {
      const op = parent.operatorToken.kind;
      if (op === t.SyntaxKind.EqualsToken && parent.left === at) return { kind: "assign" };
      if (op === t.SyntaxKind.EqualsEqualsEqualsToken || op === t.SyntaxKind.ExclamationEqualsEqualsToken || op === t.SyntaxKind.EqualsEqualsToken || op === t.SyntaxKind.ExclamationEqualsToken
        || op === t.SyntaxKind.InstanceOfKeyword || (op === t.SyntaxKind.AmpersandAmpersandToken && parent.left === at)) return { kind: "test" };
      return { kind: "escape", detail: parent.operatorToken.getText(sf) };
    }
    if (t.isPrefixUnaryExpression(parent) && parent.operator === t.SyntaxKind.ExclamationToken) return { kind: "test" };
    if (t.isTypeOfExpression(parent) || t.isIfStatement(parent) || (t.isConditionalExpression(parent) && parent.condition === at)) return { kind: "test" };
    if (t.isVariableDeclaration(parent) && parent.initializer === at && t.isIdentifier(parent.name)) return { kind: "alias", detail: parent.name.text };
    if (t.isExpressionStatement(parent)) return { kind: "test" };
    return { kind: "escape", detail: t.SyntaxKind[parent.kind] };
  }

  /** Whether every function a call reaches only reads its parameter `j` (and passes it on only to such parameters). */
  private paramReadOnly(callee: ts.Expression, j: number, file: string, depth: number): boolean {
    const t = typescript();
    if (!t.isIdentifier(callee) || j < 0) return false;
    const defs = this.resolve(callee.text, file);
    if (defs.length === 0 || depth > 4) return false;
    return defs.every((d) => {
      const key = `${d.parsed.file}#${d.node.pos}#${j}`;
      const memo = this.readOnlyMemo.get(key);
      if (memo !== undefined) return memo;
      this.readOnlyMemo.set(key, false);
      const p = d.params[j];
      let ok = !!p && !!d.node.body && !d.node.parameters[j]?.dotDotDotToken;
      if (ok) {
        const visit = (x: ts.Node): void => {
          if (!ok) return;
          if (t.isIdentifier(x) && x.text === p && x !== d.node.parameters[j]!.name && !(t.isPropertyAccessExpression(x.parent) && x.parent.name === x) && !(t.isPropertyAssignment(x.parent) && x.parent.name === x)) {
            if (!this.readOnly(x, d.parsed, depth)) ok = false;
          }
          t.forEachChild(x, visit);
        };
        visit(d.node.body!);
      }
      this.readOnlyMemo.set(key, ok);
      return ok;
    });
  }

  /** Whether an occurrence only reads the array. */
  private readOnly(x: ts.Expression, p: Parsed, depth: number): boolean {
    const o = this.occurrence(x, p.sf);
    if (o.kind === "view") return this.readOnly(o.view!, p, depth);
    if (o.kind === "arg") return this.paramReadOnly(o.call!.expression, o.arg!, p.file, depth + 1);
    return o.kind === "elemRead" || o.kind === "prop" || o.kind === "test" || o.kind === "copyArg" || o.kind === "method";
  }

  /** Records one occurrence `node` of a field's array (`E.F`, or an alias or view of it). */
  private classify(node: ts.Expression, field: string, owner: string, p: Parsed, fn: Fn | null): void {
    const o = this.occurrence(node, p.sf);
    if (o.kind === "view") { this.classify(o.view!, field, owner, p, fn); return; }
    // An argument the callee only reads is a read.
    if (o.kind === "arg" && this.paramReadOnly(o.call!.expression, o.arg!, p.file, 0)) { this.addUse({ kind: "copyArg", field, owner, fn, parsed: p, node }); return; }
    if (o.kind === "elemWrite") {
      this.addUse({ kind: "elemWrite", field, owner, fn, parsed: p, node });
      const g = (() => { let e: ts.Node = node.parent; while (typescript().isParenthesizedExpression(e.parent)) e = e.parent; return e.parent; })();
      const t = typescript();
      if (!(t.isBinaryExpression(g) && g.operatorToken.kind === t.SyntaxKind.EqualsToken)) this.addUse({ kind: "elemRead", field, owner, fn, parsed: p, node });
      return;
    }
    this.addUse({ kind: o.kind as UseKind, field, owner, fn, parsed: p, node, ...(o.detail ? { detail: o.detail } : {}) });
  }

  private collectUses(p: Parsed): void {
    const t = typescript();
    const visit = (n: ts.Node): void => {
      if (t.isPropertyAccessExpression(n) && t.isIdentifier(n.name) && isPath(n.expression)) {
        const fn = this.enclosing(n);
        const field = n.name.text, owner = textOf(n.expression, p.sf);
        // Assignments record the field's kinds.
        const parent = n.parent;
        if (t.isBinaryExpression(parent) && parent.left === n && parent.operatorToken.kind === t.SyntaxKind.EqualsToken) {
          const k = this.kindOfRhs(parent.right, fn);
          if (k) this.fieldKinds.set(field, new Set([...this.fieldKinds.get(field) ?? [], k]));
        }
        this.classify(n, field, owner, p, fn);
        // An alias: every use of the local stands for the field's array.
        if (t.isVariableDeclaration(parent) && parent.initializer === n && t.isIdentifier(parent.name) && fn && fn.node.body) {
          // Every use of the local, closures included (a use in a nested function is judged in that function).
          const name = parent.name.text;
          const all = (x: ts.Node): void => {
            if (t.isIdentifier(x) && x.text === name && x !== parent.name && !(t.isPropertyAccessExpression(x.parent) && x.parent.name === x)
              && !(t.isPropertyAssignment(x.parent) && x.parent.name === x)) {
              const xp = x.parent, at = this.enclosing(x);
              if (t.isBinaryExpression(xp) && xp.left === x && xp.operatorToken.kind === t.SyntaxKind.EqualsToken) this.addUse({ kind: "escape", field, owner, fn: at, parsed: p, node: x, detail: `'${name}' reassigned` });
              else if (t.isShorthandPropertyAssignment(xp)) this.addUse({ kind: "escape", field, owner, fn: at, parsed: p, node: x, detail: "stored in an object" });
              else this.classify(x, field, owner, p, at);
            }
            t.forEachChild(x, all);
          };
          all(fn.node.body);
        }
      }
      // `E["F"]`: string-keyed access is not followed, so the field is not provable.
      if (t.isElementAccessExpression(n) && t.isStringLiteral(n.argumentExpression)) this.addUse({ kind: "escape", field: n.argumentExpression.text, owner: "?", fn: this.enclosing(n), parsed: p, node: n, detail: "string-keyed access" });
      // `{ F: new K(n) }` and destructuring aliases `const { F } = E`.
      if (t.isPropertyAssignment(n) && (t.isIdentifier(n.name) || t.isStringLiteral(n.name))) {
        const k = this.kindOfRhs(n.initializer, this.enclosing(n));
        if (k) this.fieldKinds.set(n.name.text, new Set([...this.fieldKinds.get(n.name.text) ?? [], k]));
      }
      if (t.isBindingElement(n) && t.isObjectBindingPattern(n.parent)) {
        const field = n.propertyName && t.isIdentifier(n.propertyName) ? n.propertyName.text : t.isIdentifier(n.name) ? n.name.text : null;
        if (field) this.addUse({ kind: "escape", field, owner: "?", fn: this.enclosing(n), parsed: p, node: n, detail: "destructured" });
      }
      t.forEachChild(n, visit);
    };
    visit(p.sf);
  }

  private collectCalls(p: Parsed): void {
    const t = typescript();
    const refs = new Set<string>();
    const visit = (n: ts.Node): void => {
      if (t.isCallExpression(n) && t.isIdentifier(n.expression)) {
        const c: Call = { callee: n.expression.text, args: n.arguments.map((a) => (isPath(unparen(a)) ? textOf(a, p.sf) : "")), fn: this.enclosing(n), parsed: p, node: n };
        if (c.fn) this.calls.set(c.fn, [...this.calls.get(c.fn) ?? [], c]);
        this.callsByName.set(c.callee, [...this.callsByName.get(c.callee) ?? [], c]);
      } else if (t.isIdentifier(n) && this.byName.has(n.text)) {
        const pr = n.parent;
        const declared = (isFunctionLike(pr) && (pr as ts.FunctionLikeDeclaration).name === n) || (t.isVariableDeclaration(pr) && pr.name === n)
          || (t.isPropertyAccessExpression(pr) && pr.name === n) || (t.isPropertyAssignment(pr) && pr.name === n) || t.isImportSpecifier(pr) || t.isExportSpecifier(pr)
          || t.isImportClause(pr) || (t.isCallExpression(pr) && pr.expression === n) || t.isMethodDeclaration(pr) || t.isParameter(pr);
        if (!declared) refs.add(n.text);
      }
      t.forEachChild(n, visit);
    };
    visit(p.sf);
    this.valueRefs.set(p.file, refs);
  }

  private collectAssigns(fn: Fn): void {
    const t = typescript();
    const own = new Set<string>();
    const sf = fn.parsed.sf;
    const target = (e: ts.Expression) => { e = unparen(e); if (t.isPropertyAccessExpression(e) && isPath(e.expression)) own.add(`${textOf(e.expression, sf)}.${e.name.text}`); };
    walkOwn(fn.node, (n) => {
      if (t.isAwaitExpression(n) || t.isYieldExpression(n)) fn.awaits = true;
      if (t.isBinaryExpression(n) && n.operatorToken.kind >= t.SyntaxKind.FirstAssignment && n.operatorToken.kind <= t.SyntaxKind.LastAssignment) target(n.left);
      if ((t.isPrefixUnaryExpression(n) || t.isPostfixUnaryExpression(n)) && (n.operator === t.SyntaxKind.PlusPlusToken || n.operator === t.SyntaxKind.MinusMinusToken)) target(n.operand);
    });
    this.assigns.set(fn, own);
  }

  private solveBumps(): void {
    for (const fn of this.fns) {
      const s = new Set<string>();
      for (const a of this.assigns.get(fn)!) {
        const dot = a.lastIndexOf(".");
        const k = fn.params.indexOf(a.slice(0, dot));
        if (k >= 0) s.add(`${k}.${a.slice(dot + 1)}`);
      }
      this.paramBumps.set(fn, s);
    }
    for (let changed = true; changed;) {
      changed = false;
      for (const fn of this.fns) {
        const s = this.paramBumps.get(fn)!;
        for (const c of this.calls.get(fn) ?? []) {
          for (const [j, arg] of c.args.entries()) {
            const k = fn.params.indexOf(arg);
            if (k < 0) continue;
            for (const f of this.calleeBumps(c, j)) if (!s.has(`${k}.${f}`)) { s.add(`${k}.${f}`); changed = true; }
          }
        }
      }
    }
  }

  /** The fields every function a call may reach assigns on its parameter `j`. */
  private calleeBumps(c: Call, j: number): string[] {
    const defs = this.resolve(c.callee, c.parsed.file);
    if (defs.length === 0) return [];
    let common: string[] | null = null;
    for (const d of defs) {
      const mine: string[] = [...this.paramBumps.get(d)!].filter((x) => x.startsWith(`${j}.`)).map((x) => x.slice(`${j}.`.length));
      common = common === null ? mine : common.filter((x) => mine.includes(x));
    }
    return common ?? [];
  }

  /** Whether `fn` assigns `owner.field`, directly or by passing `owner` to a function that assigns it. */
  bumps(fn: Fn, owner: string, field: string): boolean {
    if (this.assigns.get(fn)!.has(`${owner}.${field}`)) return true;
    for (const c of this.calls.get(fn) ?? []) for (const [j, arg] of c.args.entries()) if (arg === owner && this.calleeBumps(c, j).includes(field)) return true;
    return false;
  }

  /** Whether a write in `fn` to an array of `owner` is followed by a change of `owner.field` in the same call: in
   * `fn` itself, or, when `owner` is a parameter of `fn`, in every function that calls `fn` (all of its callers are
   * visible: it is never passed or stored as a value). */
  coveredAt(fn: Fn, owner: string, field: string, depth = 0): boolean {
    if (this.bumps(fn, owner, field)) return true;
    if (depth >= 6 || fn.awaits || !fn.name) return false;
    const k = fn.params.indexOf(owner);
    if (k < 0) return false;
    const name = fn.name;
    const reaches = (file: string) => this.resolve(name, file).includes(fn);
    for (const [file, refs] of this.valueRefs) if (refs.has(name) && reaches(file)) return false;
    const sites = (this.callsByName.get(name) ?? []).filter((c) => reaches(c.parsed.file));
    if (sites.length === 0) return false;
    return sites.every((c) => c.fn !== null && !!c.args[k] && this.coveredAt(c.fn, c.args[k]!, field, depth + 1));
  }

  kindOf(field: string): ElemKind | string {
    const ks = this.fieldKinds.get(field);
    if (!ks || ks.size === 0) return `the element type of '${field}' is not known (no allocation of it is in the scanned code)`;
    if (ks.has("unknown")) return `the element type of '${field}' is not known (it is assigned something other than a typed-array allocation)`;
    if (ks.size > 1) return `'${field}' is allocated as ${[...ks].map((k) => CTOR_OF[k]).join(" and ")}`;
    return [...ks][0] as ElemKind;
  }
}

const where = (u: { parsed: Parsed; node: ts.Node }): string => {
  const lc = u.parsed.sf.getLineAndCharacterOfPosition(u.node.getStart(u.parsed.sf));
  return `${u.parsed.scope === "program" ? "" : `${u.parsed.scope} `}${relativeShown(u.parsed.file)}:${lc.line + 1}`;
};
let shownBase = "";
const relativeShown = (file: string): string => {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\/(.*)$/.exec(norm(file));
  return m ? m[2]! : shownBase ? norm(relative(shownBase, file)) : norm(file);
};

/* ── one site ── */

interface Aff { k: number; c: number }
type Base = { t: "read"; arr: string; idx: Aff } | { t: "scalar"; expr: string } | { t: "lit"; v: number };
interface Term { sign: 1 | -1; base: Base }
type Val = { terms: Term[] };

interface InputArr { name: string; field: string; owner: string; kind: ElemKind }
interface Lane { c: number; val: Val }
export interface SitePlan {
  site: UploadSite;
  parsed: Parsed;
  fn: Fn;
  loop: ts.ForStatement;
  sinkStmt: ts.Statement;
  device: string;
  target: string;
  targetOffset: string;
  size: string;
  count: string;
  owner: string;
  version: string;
  stride: number;
  destKind: ElemKind;
  lanes: Lane[];
  inputs: InputArr[];
  scalars: string[];
}

class Refuse extends Error {}
const refuse = (why: string): never => { throw new Refuse(why); };

function affineText(a: Aff, v = "i"): string {
  if (a.k === 0) return String(a.c);
  const head = a.k === 1 ? v : `${v} * ${a.k}`;
  return a.c === 0 ? head : a.c > 0 ? `${head} + ${a.c}` : `${head} - ${-a.c}`;
}

/** The analysis of one `writeBuffer` call: a plan when it qualifies, else the reason. */
function analyzeSite(call: ts.CallExpression, p: Parsed, facts: Facts): SitePlan | string {
  const t = typescript();
  const sf = p.sf;
  const callee = call.expression as ts.PropertyAccessExpression;
  const fn = (() => { for (let x: ts.Node | undefined = call.parent; x; x = x.parent) if (isFunctionLike(x)) return facts.fnByNode.get(x) ?? null; return null; })();
  if (!fn) return "the upload is not inside a function";
  let queue = unparen(callee.expression);
  // `const queue = device.queue;` in the function.
  if (t.isIdentifier(queue)) {
    const name = queue.text;
    let init: ts.Expression | null = null;
    walkOwn(fn.node, (x) => { if (t.isVariableDeclaration(x) && t.isIdentifier(x.name) && x.name.text === name && x.initializer && (x.parent.flags & t.NodeFlags.Const)) init = x.initializer; });
    if (init !== null) queue = unparen(init);
  }
  if (!t.isPropertyAccessExpression(queue) || queue.name.text !== "queue" || !isPath(queue.expression)) return `the queue is '${textOf(queue, sf)}', not '<device>.queue' (the lowering hands that device to the kernel lane)`;
  const device = textOf(queue.expression, sf);
  const [buf, off, data, dataOffset, size] = call.arguments;
  if (call.arguments.length < 5) return call.arguments.length === 3 ? `the upload sends '${textOf(call.arguments[2]!, sf)}' whole, so its size is not tied to a loop's count` : `the upload names no size (${call.arguments.length} arguments)`;
  if (!buf || !off || !data || !dataOffset || !size || call.arguments.length !== 5) return "the upload does not name its data's buffer, offset and size (`writeBuffer(buffer, offset, a.buffer, a.byteOffset, size)`)";
  const d = unparen(data), dOff = unparen(dataOffset);
  if (!t.isPropertyAccessExpression(d) || d.name.text !== "buffer" || !isPath(d.expression)) return `the uploaded data is '${textOf(data, sf)}', not '<array>.buffer'`;
  const arrText = textOf(d.expression, sf);
  if (textOf(dOff, sf) !== `${arrText}.byteOffset`) return `the upload starts at '${textOf(dataOffset, sf)}', not at '${arrText}.byteOffset' (a sub-range upload)`;
  for (const e of [buf, off, size]) if (!pure(e)) return `'${textOf(e, sf)}' in the upload is not a plain expression`;
  // The statement and the loop before it.
  let stmt: ts.Node = call;
  while (t.isParenthesizedExpression(stmt.parent)) stmt = stmt.parent;
  if (!t.isExpressionStatement(stmt.parent)) return "the upload is not a statement of its own";
  const sinkStmt = stmt.parent;
  if (!t.isBlock(sinkStmt.parent) && !t.isSourceFile(sinkStmt.parent)) return "the upload is the only statement of its branch (no producing loop before it)";
  const siblings = (sinkStmt.parent as ts.Block).statements;
  const at = siblings.indexOf(sinkStmt);
  const writesArr = (s: ts.Statement) => s.getText(sf).replace(/\s+/g, "").includes(`${arrText}[`);
  const prev = at > 0 ? siblings[at - 1]! : null;
  if (!prev || !t.isForStatement(prev) || !writesArr(prev)) {
    const earlier = siblings.slice(0, Math.max(0, at - 1)).some((s) => t.isForStatement(s) && writesArr(s));
    return earlier ? "statements stand between the producing loop and its upload" : "no producing loop before the upload (the uploaded array is filled elsewhere)";
  }
  const loop = prev;
  // The output array: a local, or a field that is scratch everywhere.
  const dest = destOf(d.expression, fn, facts, call);
  if (typeof dest === "string") return dest;
  const lp = loopShape(loop, sf);
  if (typeof lp === "string") return lp;
  // The body.
  const body = translateBody(loop, lp.i, arrText, fn, facts);
  if (typeof body === "string") return body;
  const cover = coverage(body.stores, lp.count, size, sf);
  if (typeof cover === "string") return cover;
  if (body.inputs.length === 0) return "the loop reads no array (its values are not a function of versioned inputs)";
  // The version guard and the inputs it covers.
  const guard = versionGuard(fn, sf);
  if (!guard) return "no version guard: the function does not return early when its object's version is unchanged, so its inputs would upload on every run";
  for (const inp of body.inputs) {
    if (inp.owner !== guard.owner) return `the input '${inp.name}' is a field of '${inp.owner}', not of '${guard.owner}' (whose '${guard.field}' guards the function)`;
    const k = facts.kindOf(inp.field);
    if (!(k in CTOR_OF)) return k;
    inp.kind = k as ElemKind;
    if (!["f32", "f64", "u32", "i32"].includes(inp.kind)) return `the input '${inp.name}' is a ${CTOR_OF[inp.kind]} (the kernel lane reads 32-bit elements and f64 as f32 pairs)`;
    const cov = covered(inp.field, guard.field, facts);
    if (cov) return cov;
  }
  const destKind = dest.kind;
  if (!["f32", "u32", "i32"].includes(destKind)) return `the uploaded array is a ${CTOR_OF[destKind]} (the kernel lane writes 32-bit elements)`;
  // Values: copies of same-kind elements and literals are exact; anything summed is f32-pair arithmetic.
  for (const l of cover.lanes) {
    const v = l.val;
    for (const term of v.terms) if (term.base.t === "read") {
      const k = body.inputs.find((x) => x.name === (term.base as { arr: string }).arr)!.kind;
      if ((k === "u32" || k === "i32") && (v.terms.length !== 1 || k !== destKind)) return `lane ${l.c} computes with ${CTOR_OF[k]} elements (integer inputs are copied into an array of their own kind only)`;
    }
    if (destKind !== "f32" && !(v.terms.length === 1 && v.terms[0]!.sign === 1 && v.terms[0]!.base.t === "read")) return `lane ${l.c} of a ${CTOR_OF[destKind]} output is not a copy`;
  }
  const exact = cover.lanes.every((l) => l.val.terms.length <= 1 && (l.val.terms.length === 0 || l.val.terms[0]!.sign === 1) && (l.val.terms[0]?.base.t !== "scalar"));
  const scalars = [...new Set(cover.lanes.flatMap((l) => l.val.terms.filter((x) => x.base.t === "scalar").map((x) => (x.base as { expr: string }).expr)))];
  const lc = sf.getLineAndCharacterOfPosition(call.getStart(sf));
  const site: UploadSite = {
    scope: p.scope, file: relativeShown(p.file), line: lc.line + 1, column: lc.character + 1, function: fn.name, sink: textOf(callee, sf), verdict: "lowerable",
    precision: exact ? "exact" : "relaxed", recordBytes: cover.stride * 4, inputs: body.inputs.map(({ name, field, kind }) => ({ name, field, kind })), scalars, version: `${guard.owner}.${guard.field}`,
  };
  return { site, parsed: p, fn, loop, sinkStmt, device, target: textOf(buf, sf), targetOffset: textOf(off, sf), size: textOf(size, sf), count: lp.count, owner: guard.owner, version: `${guard.owner}.${guard.field}`,
    stride: cover.stride, destKind, lanes: cover.lanes, inputs: body.inputs, scalars };
}

function pure(e: ts.Expression): boolean {
  const t = typescript();
  e = unparen(e);
  if (isPath(e) || t.isNumericLiteral(e)) return true;
  if (t.isBinaryExpression(e) && [t.SyntaxKind.PlusToken, t.SyntaxKind.MinusToken, t.SyntaxKind.AsteriskToken, t.SyntaxKind.SlashToken].includes(e.operatorToken.kind)) return pure(e.left) && pure(e.right);
  if (t.isPrefixUnaryExpression(e) && e.operator === t.SyntaxKind.MinusToken) return pure(e.operand);
  return false;
}

/** The uploaded array: a field that is scratch in all the scanned code, or a local allocation that stays local. */
function destOf(arr: ts.Expression, fn: Fn, facts: Facts, siteCall: ts.CallExpression): { kind: ElemKind } | string {
  const t = typescript();
  const sf = fn.parsed.sf;
  let field: string | null = null;
  if (t.isPropertyAccessExpression(arr)) field = arr.name.text;
  else if (t.isIdentifier(arr)) {
    let init: ts.Expression | null = null;
    walkOwn(fn.node, (x) => { if (t.isVariableDeclaration(x) && t.isIdentifier(x.name) && x.name.text === arr.text && x.initializer) init = x.initializer; });
    if (init === null) return `the uploaded array '${arr.text}' is not declared in the function`;
    const i = unparen(init as ts.Expression);
    if (t.isPropertyAccessExpression(i) && isPath(i.expression)) field = i.name.text;
    else {
      const k = facts.ctorKind(i);
      if (!k) return `the uploaded array '${arr.text}' is '${textOf(i, sf)}', neither a field nor an allocation`;
      // A local allocation: it must not leave the function.
      let leaves: string | null = null;
      walkOwn(fn.node, (x) => {
        if (!t.isIdentifier(x) || x.text !== arr.text) return;
        const xp = x.parent;
        if (t.isVariableDeclaration(xp) && xp.name === x) return;
        if (t.isElementAccessExpression(xp) && xp.expression === x) return;
        if (t.isPropertyAccessExpression(xp) && xp.expression === x && (xp.name.text === "buffer" || HARMLESS_PROPS.has(xp.name.text))) return;
        leaves ??= `the local array '${arr.text}' leaves the function (${t.SyntaxKind[xp.kind]})`;
      });
      return leaves ?? { kind: k };
    }
  } else return `the uploaded array is '${textOf(arr, sf)}'`;
  const k = facts.kindOf(field);
  if (!(k in CTOR_OF)) return k;
  const bad = (facts.uses.get(field) ?? []).find((u) => !["assign", "alias", "elemWrite", "prop", "sinkData", "test"].includes(u.kind));
  if (bad) return `the uploaded array '${field}' is not scratch: ${bad.kind === "elemRead" ? "the CPU reads it" : bad.kind === "arg" ? `it is passed to '${bad.detail}'` : bad.kind === "mutate" || bad.kind === "method" ? `'.${bad.detail}()' is called on it` : `it is used as a value (${bad.detail ?? bad.kind})`} at ${where(bad)}`;
  // Every other upload of it follows a loop writing all of it.
  for (const u of facts.uses.get(field) ?? []) {
    if (u.kind !== "sinkData") continue;
    const c = u.node.parent?.parent;
    if (!c || !t.isCallExpression(c) || c === siteCall) continue;
    const verdict = otherUploadCovered(c, u, facts);
    if (verdict) return `the uploaded array '${field}' is not scratch: ${verdict} at ${where(u)}`;
  }
  return { kind: k as ElemKind };
}

/** Another upload of a scratch array: right after a loop that writes all of the uploaded range. */
function otherUploadCovered(c: ts.CallExpression, u: Use, facts: Facts): string | null {
  const t = typescript();
  const sf = u.parsed.sf;
  const data = unparen(c.arguments[2]!) as ts.PropertyAccessExpression;
  const arrText = textOf(data.expression, sf);
  if (!c.arguments[3] || textOf(c.arguments[3], sf) !== `${arrText}.byteOffset` || !c.arguments[4]) return "an upload of it starts at another offset";
  let stmt: ts.Node = c;
  while (t.isParenthesizedExpression(stmt.parent)) stmt = stmt.parent;
  if (!t.isExpressionStatement(stmt.parent) || !t.isBlock(stmt.parent.parent)) return "an upload of it does not follow a loop writing it";
  const sib = stmt.parent.parent.statements, at = sib.indexOf(stmt.parent);
  const prev = at > 0 ? sib[at - 1]! : null;
  if (!prev || !t.isForStatement(prev) || !u.fn) return "an upload of it does not follow a loop writing it";
  const lp = loopShape(prev, sf);
  if (typeof lp === "string") return `the loop before an upload of it: ${lp}`;
  const stores = writePattern(prev, lp.i, arrText, sf);
  if (typeof stores === "string") return `the loop before an upload of it: ${stores}`;
  const cov = coverage(stores.map((c2) => ({ idx: c2, val: { terms: [] } })), lp.count, c.arguments[4], sf);
  void facts;
  return typeof cov === "string" ? `the loop before an upload of it: ${cov}` : null;
}

/** `for (let i = 0; i < n; i++)`: the counter and the count's text. */
function loopShape(loop: ts.ForStatement, sf: ts.SourceFile): { i: string; count: string } | string {
  const t = typescript();
  const init = loop.initializer;
  if (!init || !t.isVariableDeclarationList(init) || init.declarations.length !== 1) return "the loop does not declare one counter";
  const decl = init.declarations[0]!;
  if (!t.isIdentifier(decl.name) || !decl.initializer) return "the loop does not declare one counter";
  const i = decl.name.text;
  if (textOf(decl.initializer, sf) !== "0") return `the loop starts at '${textOf(decl.initializer, sf)}', not 0`;
  const cond = loop.condition && unparen(loop.condition);
  if (!cond || !t.isBinaryExpression(cond) || cond.operatorToken.kind !== t.SyntaxKind.LessThanToken || !t.isIdentifier(cond.left) || cond.left.text !== i) return `the loop's test is not '${i} < n'`;
  if (!pure(cond.right)) return `the loop's count '${textOf(cond.right, sf)}' is not a plain expression`;
  const inc = loop.incrementor && unparen(loop.incrementor);
  const ok = inc && ((t.isPostfixUnaryExpression(inc) || t.isPrefixUnaryExpression(inc)) && inc.operator === t.SyntaxKind.PlusPlusToken && t.isIdentifier(inc.operand) && inc.operand.text === i
    || t.isBinaryExpression(inc) && inc.operatorToken.kind === t.SyntaxKind.PlusEqualsToken && t.isIdentifier(inc.left) && inc.left.text === i && textOf(inc.right, sf) === "1");
  if (!ok) return `the loop does not step '${i}' by 1`;
  return { i, count: textOf(cond.right, sf) };
}

interface Store { idx: Aff; val: Val }

/** Evaluates the loop body: its stores to `out`, the input arrays it reads and the values. */
function translateBody(loop: ts.ForStatement, i: string, out: string, fn: Fn, facts: Facts): { stores: Store[]; inputs: InputArr[] } | string {
  const t = typescript();
  const sf = fn.parsed.sf;
  const stores: Store[] = [];
  const inputs: InputArr[] = [];
  type Bind = { aff: Aff } | { val: Val };
  const locals = new Set<string>();
  const visitDecls = (n: ts.Node): void => { if (t.isVariableDeclaration(n) && t.isIdentifier(n.name)) locals.add(n.name.text); t.forEachChild(n, visitDecls); };
  visitDecls(loop.statement);
  const assignedIn = new Set<string>();
  const visitAssigns = (n: ts.Node): void => {
    if (t.isBinaryExpression(n) && n.operatorToken.kind >= t.SyntaxKind.FirstAssignment && n.operatorToken.kind <= t.SyntaxKind.LastAssignment && t.isIdentifier(unparen(n.left))) assignedIn.add((unparen(n.left) as ts.Identifier).text);
    t.forEachChild(n, visitAssigns);
  };
  visitAssigns(loop.statement);

  const inputOf = (name: string): InputArr => {
    const known = inputs.find((x) => x.name === name);
    if (known) return known;
    // `const a = O.F` in the function.
    let init: ts.Expression | null = null, kind: ts.NodeFlags = 0 as ts.NodeFlags;
    walkOwn(fn.node, (x) => { if (t.isVariableDeclaration(x) && t.isIdentifier(x.name) && x.name.text === name && x.initializer) { init = x.initializer; kind = (x.parent as ts.VariableDeclarationList).flags; } });
    if (init === null) refuse(`the input '${name}' is not declared in the function`);
    const e = unparen(init as unknown as ts.Expression);
    if (!(kind & t.NodeFlags.Const) || !t.isPropertyAccessExpression(e) || !isPath(e.expression)) refuse(`the input '${name}' is '${textOf(e, sf)}', not a const field of an object`);
    const pa = e as ts.PropertyAccessExpression;
    const inp: InputArr = { name, field: pa.name.text, owner: textOf(pa.expression, sf), kind: "f32" };
    inputs.push(inp);
    return inp;
  };

  const affine = (e: ts.Expression, env: Map<string, Bind>): Aff => {
    e = unparen(e);
    if (t.isNumericLiteral(e)) { const v = Number(e.text); if (!Number.isInteger(v)) refuse(`the index '${textOf(e, sf)}' is not an integer`); return { k: 0, c: v }; }
    if (t.isIdentifier(e)) {
      if (e.text === i) return { k: 1, c: 0 };
      const b = env.get(e.text);
      if (b && "aff" in b) return b.aff;
      return refuse(`the index uses '${e.text}', so it is not affine in '${i}'`);
    }
    if (t.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === t.SyntaxKind.PlusToken || op === t.SyntaxKind.MinusToken) {
        const a = affine(e.left, env), b = affine(e.right, env), s = op === t.SyntaxKind.PlusToken ? 1 : -1;
        return { k: a.k + s * b.k, c: a.c + s * b.c };
      }
      if (op === t.SyntaxKind.AsteriskToken) {
        const a = affine(e.left, env), b = affine(e.right, env);
        if (a.k !== 0 && b.k !== 0) refuse("an index product of two variables is not affine");
        return a.k === 0 ? { k: a.c * b.k, c: a.c * b.c } : { k: b.c * a.k, c: b.c * a.c };
      }
    }
    return refuse(`the index '${textOf(e, sf)}' is not affine in '${i}'`);
  };

  const value = (e: ts.Expression, env: Map<string, Bind>): Val => {
    e = unparen(e);
    if (t.isNumericLiteral(e)) return { terms: [{ sign: 1, base: { t: "lit", v: Number(e.text) } }] };
    if (t.isPrefixUnaryExpression(e) && e.operator === t.SyntaxKind.MinusToken) return { terms: value(e.operand, env).terms.map((x) => ({ ...x, sign: (x.sign === 1 ? -1 : 1) as 1 | -1 })) };
    if (t.isBinaryExpression(e) && (e.operatorToken.kind === t.SyntaxKind.PlusToken || e.operatorToken.kind === t.SyntaxKind.MinusToken)) {
      const a = value(e.left, env), b = value(e.right, env);
      const neg = e.operatorToken.kind === t.SyntaxKind.MinusToken;
      return { terms: [...a.terms, ...b.terms.map((x) => ({ ...x, sign: (neg ? (x.sign === 1 ? -1 : 1) : x.sign) as 1 | -1 }))] };
    }
    if (t.isElementAccessExpression(e) && t.isIdentifier(e.expression)) {
      const name = e.expression.text;
      if (name === out) return refuse(`the loop reads its output '${out}'`);
      const inp = inputOf(name);
      return { terms: [{ sign: 1, base: { t: "read", arr: inp.name, idx: affine(e.argumentExpression, env) } }] };
    }
    if (t.isElementAccessExpression(e)) return refuse(`'${textOf(e, sf)}' reads an array that is not a local of the function`);
    if (t.isIdentifier(e)) {
      if (e.text === i) return refuse(`the counter '${i}' is used as a value (an integer stored as a float)`);
      const b = env.get(e.text);
      if (b && "val" in b) return b.val;
      if (b) return refuse(`'${e.text}' (an index) is used as a value`);
      if (locals.has(e.text) || assignedIn.has(e.text)) return refuse(`'${e.text}' changes inside the loop`);
      return { terms: [{ sign: 1, base: { t: "scalar", expr: e.text } }] };
    }
    if (isPath(e)) {
      const s = textOf(e, sf);
      if (s.startsWith(`${out}.`)) return refuse(`the loop reads '${s}'`);
      return { terms: [{ sign: 1, base: { t: "scalar", expr: s } }] };
    }
    if (t.isCallExpression(e) && textOf(e.expression, sf) === "Math.fround" && e.arguments.length === 1) {
      const v = value(e.arguments[0]!, env);
      if (v.terms.length === 1 && v.terms[0]!.sign === 1 && v.terms[0]!.base.t === "read") return v;
      return refuse("Math.fround of a computed value (only the store rounds)");
    }
    if (t.isCallExpression(e)) return refuse(`the loop calls '${textOf(e.expression, sf)}'`);
    if (t.isBinaryExpression(e)) return refuse(`'${e.operatorToken.getText(sf)}' in a stored value (sums and differences of the inputs only)`);
    return refuse(`'${textOf(e, sf)}' in a stored value`);
  };

  const statement = (s: ts.Statement, env: Map<string, Bind>): void => {
    if (t.isBlock(s)) { const inner = new Map(env); for (const x of s.statements) statement(x, inner); return; }
    if (t.isVariableStatement(s)) {
      if (!(s.declarationList.flags & t.NodeFlags.Const)) refuse("a 'let' in the loop body");
      for (const d of s.declarationList.declarations) {
        if (!t.isIdentifier(d.name) || !d.initializer) refuse("a destructuring declaration in the loop body");
        const name = (d.name as ts.Identifier).text;
        let asIndex: string | null = null;
        try { env.set(name, { aff: affine(d.initializer!, env) }); } catch (e) {
          if (!(e instanceof Refuse)) throw e;
          asIndex = e.message;
        }
        if (asIndex !== null) {
          try { env.set(name, { val: value(d.initializer!, env) }); } catch (e) {
            if (!(e instanceof Refuse)) throw e;
            refuse(`'${name}' is neither an index (${asIndex}) nor a stored value (${e.message})`);
          }
        }
      }
      return;
    }
    if (t.isExpressionStatement(s)) {
      const x = unparen(s.expression);
      if (!t.isBinaryExpression(x) || x.operatorToken.kind !== t.SyntaxKind.EqualsToken) return refuse(`'${textOf(x, sf).slice(0, 40)}' in the loop body`);
      const left = unparen(x.left);
      if (!t.isElementAccessExpression(left) || textOf(left.expression, sf) !== out) return refuse(`the loop writes '${textOf(left, sf)}' too`);
      stores.push({ idx: affine(left.argumentExpression, env), val: value(x.right, env) });
      return;
    }
    if (t.isForStatement(s)) {
      const init = s.initializer;
      const decl = init && t.isVariableDeclarationList(init) && init.declarations.length === 1 ? init.declarations[0]! : null;
      const cond = s.condition && unparen(s.condition);
      if (!decl || !t.isIdentifier(decl.name) || !decl.initializer || !t.isNumericLiteral(unparen(decl.initializer)) || !cond || !t.isBinaryExpression(cond)
        || cond.operatorToken.kind !== t.SyntaxKind.LessThanToken || !t.isNumericLiteral(unparen(cond.right))) return refuse("an inner loop whose bounds are not literals");
      const f = decl.name.text, from = Number((unparen(decl.initializer) as ts.NumericLiteral).text), to = Number((unparen(cond.right) as ts.NumericLiteral).text);
      const inc = s.incrementor && unparen(s.incrementor);
      if (!inc || !((t.isPostfixUnaryExpression(inc) || t.isPrefixUnaryExpression(inc)) && inc.operator === t.SyntaxKind.PlusPlusToken)) return refuse("an inner loop that does not step by 1");
      if (to - from > 64) return refuse(`an inner loop of ${to - from} iterations (64 at most are unrolled)`);
      for (let v = from; v < to; v++) { const inner = new Map(env); inner.set(f, { aff: { k: 0, c: v } }); statement(s.statement, inner); }
      return;
    }
    return refuse(`${t.SyntaxKind[s.kind].replace(/Statement$/, "").toLowerCase()} statement in the loop body`);
  };
  try {
    statement(loop.statement, new Map());
  } catch (e) {
    if (e instanceof Refuse) return e.message;
    throw e;
  }
  void facts;
  return { stores, inputs };
}

/** The output indices a loop writes (`out[k * i + c] = …`), for the coverage of another upload. */
function writePattern(loop: ts.ForStatement, i: string, out: string, sf: ts.SourceFile): Aff[] | string {
  const t = typescript();
  const found: Aff[] = [];
  const affine = (e: ts.Expression, env: Map<string, Aff>): Aff | null => {
    e = unparen(e);
    if (t.isNumericLiteral(e)) return { k: 0, c: Number(e.text) };
    if (t.isIdentifier(e)) return e.text === i ? { k: 1, c: 0 } : env.get(e.text) ?? null;
    if (t.isBinaryExpression(e)) {
      const a = affine(e.left, env), b = affine(e.right, env);
      if (!a || !b) return null;
      if (e.operatorToken.kind === t.SyntaxKind.PlusToken) return { k: a.k + b.k, c: a.c + b.c };
      if (e.operatorToken.kind === t.SyntaxKind.MinusToken) return { k: a.k - b.k, c: a.c - b.c };
      if (e.operatorToken.kind === t.SyntaxKind.AsteriskToken && (a.k === 0 || b.k === 0)) return a.k === 0 ? { k: a.c * b.k, c: a.c * b.c } : { k: b.c * a.k, c: b.c * a.c };
    }
    return null;
  };
  let bad: string | null = null;
  const go = (s: ts.Node, env: Map<string, Aff>): void => {
    if (t.isVariableDeclaration(s) && t.isIdentifier(s.name) && s.initializer) { const a = affine(s.initializer, env); if (a) env.set(s.name.text, a); }
    if (t.isForStatement(s) && s !== loop) {
      const init = s.initializer, decl = init && t.isVariableDeclarationList(init) ? init.declarations[0] : undefined, cond = s.condition && unparen(s.condition);
      if (decl && t.isIdentifier(decl.name) && decl.initializer && t.isNumericLiteral(unparen(decl.initializer)) && cond && t.isBinaryExpression(cond) && t.isNumericLiteral(unparen(cond.right))) {
        for (let v = Number((unparen(decl.initializer) as ts.NumericLiteral).text); v < Number((unparen(cond.right) as ts.NumericLiteral).text); v++) { const inner = new Map(env); inner.set(decl.name.text, { k: 0, c: v }); go(s.statement, inner); }
        return;
      }
    }
    if (t.isBinaryExpression(s) && s.operatorToken.kind === t.SyntaxKind.EqualsToken) {
      const l = unparen(s.left);
      if (t.isElementAccessExpression(l) && textOf(l.expression, sf) === out) {
        const a = affine(l.argumentExpression, env);
        if (!a) bad ??= `the write '${textOf(l, sf)}' is not affine in '${i}'`;
        else found.push(a);
      }
    }
    if (isFunctionLike(s)) return;
    t.forEachChild(s, (c) => go(c, env));
  };
  go(loop.statement, new Map());
  return bad ?? found;
}

/** The stores cover every element of the uploaded range exactly once per record: [0, k) at stride k, and the upload
 * is n × 4k bytes. */
function coverage(stores: Store[], count: string, size: ts.Expression, sf: ts.SourceFile): { stride: number; lanes: Lane[] } | string {
  if (stores.length === 0) return "the loop writes nothing";
  const k = stores[0]!.idx.k;
  if (k <= 0 || stores.some((s) => s.idx.k !== k)) return `the loop writes at strides ${[...new Set(stores.map((s) => s.idx.k))].join(" and ")} of its counter`;
  const lanes = new Map<number, Val>();
  for (const s of stores) {
    if (s.idx.c < 0 || s.idx.c >= k) return `the loop writes element ${s.idx.c} of a ${k}-element record`;
    if (lanes.has(s.idx.c)) return `the loop writes element ${s.idx.c} of each record twice`;
    lanes.set(s.idx.c, s.val);
  }
  if (lanes.size !== k) return `the loop writes ${lanes.size} of each record's ${k} elements`;
  const bytes = 4 * k, sz = textOf(size, sf);
  if (sz !== `${count}*${bytes}` && sz !== `${bytes}*${count}` && !(bytes === 4 && sz === `${count}*4`)) return `the upload's size '${sz}' is not the loop's ${count} × ${bytes} bytes`;
  return { stride: k, lanes: [...lanes.entries()].sort((a, b) => a[0] - b[0]).map(([c, val]) => ({ c, val })) };
}

/** `if (P === O.v) return …;` among the function's first statements, P a parameter and O a plain owner. */
function versionGuard(fn: Fn, sf: ts.SourceFile): { owner: string; field: string } | null {
  const t = typescript();
  const body = fn.node.body;
  if (!body || !t.isBlock(body)) return null;
  for (const st of body.statements.slice(0, 4)) {
    if (!t.isIfStatement(st)) continue;
    const ret = t.isBlock(st.thenStatement) ? st.thenStatement.statements[0] : st.thenStatement;
    if (!ret || !t.isReturnStatement(ret)) continue;
    const c = unparen(st.expression);
    if (!t.isBinaryExpression(c) || (c.operatorToken.kind !== t.SyntaxKind.EqualsEqualsEqualsToken && c.operatorToken.kind !== t.SyntaxKind.EqualsEqualsToken)) continue;
    for (const [a, b] of [[c.left, c.right], [c.right, c.left]] as const) {
      const pa = unparen(a), pb = unparen(b);
      if (t.isIdentifier(pa) && fn.params.includes(pa.text) && t.isPropertyAccessExpression(pb) && isPath(pb.expression)) return { owner: textOf(pb.expression, sf), field: pb.name.text };
    }
  }
  return null;
}

/** Null when every write to `field`'s arrays in the scanned code bumps `version` on the same object; else why not. */
function covered(field: string, version: string, facts: Facts): string | null {
  for (const u of facts.uses.get(field) ?? []) {
    if (u.kind === "escape") return `the input '${field}' escapes (${u.detail ?? "used as a value"}) at ${where(u)}`;
    if (u.kind === "method") continue;
    if (u.kind !== "elemWrite" && u.kind !== "mutate" && u.kind !== "arg") continue;
    if (!u.fn) return `'${field}' is written outside a function at ${where(u)}`;
    if (u.fn.awaits) return `'${field}' is written in an async function at ${where(u)}`;
    if (!facts.coveredAt(u.fn, u.owner, version)) return `'${field}' is ${u.kind === "arg" ? `passed to '${u.detail}'` : "written"} at ${where(u)} without a change of '${u.owner}.${version}'`;
  }
  return null;
}

/** Every use of a field's arrays in the scanned code, and for each write whether a change of `version` on its owner
 * covers it: what the version proof of a site rests on (upload-sites.mjs --explain). */
export function explainField(files: { file: string; text: string; scope: string; sites: boolean }[], field: string, version: string): { at: string; kind: string; owner: string; covered?: boolean; detail?: string }[] {
  const parsed: Parsed[] = files.map((f) => ({ ...f, sf: parse(f.file, f.text) }));
  const facts = new Facts(parsed);
  return (facts.uses.get(field) ?? []).map((u) => ({ at: where(u), kind: u.kind, owner: u.owner, ...(u.detail ? { detail: u.detail } : {}),
    ...(u.kind === "elemWrite" || u.kind === "mutate" || u.kind === "arg" ? { covered: !!u.fn && !u.fn.awaits && facts.coveredAt(u.fn, u.owner, version) } : {}) }));
}

/* ── the scan ── */

export function scanUploadSites(files: { file: string; text: string; scope: string; sites: boolean }[]): { report: UploadKernelsReport; plans: SitePlan[] } {
  const t = typescript();
  const parsed: Parsed[] = files.map((f) => ({ ...f, sf: parse(f.file, f.text) }));
  const facts = new Facts(parsed);
  const sites: UploadSite[] = [], plans: SitePlan[] = [];
  for (const p of parsed) {
    if (!p.sites) continue;
    const visit = (n: ts.Node): void => {
      if (t.isCallExpression(n) && t.isPropertyAccessExpression(n.expression) && n.expression.name.text === "writeBuffer") {
        const r = analyzeSite(n, p, facts);
        if (typeof r === "string") {
          const lc = p.sf.getLineAndCharacterOfPosition(n.getStart(p.sf));
          let fn: string | null = null;
          for (let x: ts.Node | undefined = n.parent; x; x = x.parent) if (isFunctionLike(x)) { fn = fnName(x); break; }
          sites.push({ scope: p.scope, file: relativeShown(p.file), line: lc.line + 1, column: lc.character + 1, function: fn, sink: textOf(n.expression, p.sf), verdict: "refused", reason: r });
        } else { sites.push(r.site); plans.push(r); }
      }
      t.forEachChild(n, visit);
    };
    visit(p.sf);
  }
  return { report: { sites, warnings: [] }, plans };
}

/* ── generation ── */

const ident = (s: string): string => s.replace(/[^A-Za-z0-9_]/g, "_");

function termHi(term: Term, inputs: InputArr[], scalarIndex: Map<string, number>): { hi: string; lo: string | null } {
  const b = term.base;
  if (b.t === "lit") {
    const hi = Math.fround(b.v), lo = Math.fround(b.v - hi);
    return { hi: String(hi), lo: lo !== 0 ? String(lo) : null };
  }
  if (b.t === "scalar") { const k = scalarIndex.get(b.expr)!; return { hi: `io.s${k}_hi`, lo: `io.s${k}_lo` }; }
  const inp = inputs.find((x) => x.name === b.arr)!;
  const idx = affineText(b.idx);
  return inp.kind === "f64" ? { hi: `io.in_${ident(inp.name)}_hi[${idx}]`, lo: `io.in_${ident(inp.name)}_lo[${idx}]` } : { hi: `io.in_${ident(inp.name)}[${idx}]`, lo: null };
}

function laneExpr(v: Val, inputs: InputArr[], scalarIndex: Map<string, number>): string {
  if (v.terms.length === 0) return "0";
  const parts = v.terms.map((x) => ({ sign: x.sign, ...termHi(x, inputs, scalarIndex) }));
  // One term: an f64 value rounds to its hi part (fround(hi + lo) = hi).
  if (parts.length === 1 && parts[0]!.sign === 1) return parts[0]!.hi;
  const join = (xs: { sign: 1 | -1; s: string }[]) => xs.map((x, k) => (k === 0 ? (x.sign === 1 ? x.s : `-${x.s}`) : `${x.sign === 1 ? " + " : " - "}${x.s}`)).join("");
  const hi = join(parts.map((x) => ({ sign: x.sign, s: x.hi })));
  const los = parts.filter((x) => x.lo !== null).map((x) => ({ sign: x.sign, s: x.lo! }));
  return los.length === 0 ? hi : `(${hi}) + (${join(los)})`;
}

/** The generated module of a site: its kernel, the residents mirroring its inputs, and `run`. */
export function generateSiteModule(plan: SitePlan, kernelName: string, kernelImport: string): string {
  const { stride, destKind, lanes, inputs, scalars } = plan;
  const scalarIndex = new Map(scalars.map((s, k) => [s, k]));
  const bytes = stride * 4;
  const dv = destKind === "f32" ? "Float32" : destKind === "u32" ? "Uint32" : "Int32";
  const outCtor = CTOR_OF[destKind]!;
  const lines: string[] = [];
  const precision = plan.site.precision!;
  lines.push(`// Generated by the upload-kernel pass (frontend/upload-kernels.ts) for ${plan.site.file}:${plan.site.line}${plan.site.function ? ` (${plan.site.function})` : ""}.`);
  lines.push(`// The loop before \`${plan.site.sink}\` as a kernel: its inputs mirrored on the device (uploaded when ${plan.version} changes),`);
  lines.push(`// its output written there and copied into the upload's buffer. On the CPU lane \`run\` answers false and the library's loop runs.`);
  lines.push(`import { kernel, kernelAccepts, kernelLane, LANE_CPU, resident, useKernelDevice, type Resident } from ${JSON.stringify(kernelImport)};`);
  lines.push("");
  const outType = stride === 1 ? outCtor : "OutRecords";
  if (stride > 1) {
    lines.push(`/** The uploaded records: ${stride} ${destKind} lanes, ${bytes} bytes. */`);
    lines.push("class OutRecords {");
    lines.push("  readonly view: DataView;");
    lines.push("  readonly length: number;");
    lines.push(`  constructor(data: ${outCtor}, length: number) { this.view = new DataView(data.buffer, data.byteOffset, length * ${bytes}); this.length = length; }`);
    for (let c = 0; c < stride; c++) {
      lines.push(`  getF${c}(i: number): number { return this.view.get${dv}(i * ${bytes} + ${c * 4}, true); }`);
      lines.push(`  setF${c}(i: number, v: number): void { this.view.set${dv}(i * ${bytes} + ${c * 4}, v, true); }`);
    }
    lines.push("}");
    lines.push("");
  }
  const ioFields: string[] = [`out: ${outType}`];
  for (const inp of inputs) {
    if (inp.kind === "f64") ioFields.push(`in_${ident(inp.name)}_hi: Float32Array`, `in_${ident(inp.name)}_lo: Float32Array`);
    else ioFields.push(`in_${ident(inp.name)}: ${CTOR_OF[inp.kind]}`);
  }
  scalars.forEach((_, k) => ioFields.push(`s${k}_hi: number`, `s${k}_lo: number`));
  lines.push(`interface Io { ${ioFields.join("; ")} }`);
  lines.push("");
  lines.push("function body(i: number, io: Io): void {");
  if (stride > 1) {
    lines.push("  const d = io.out;");
    for (const l of lanes) lines.push(`  d.setF${l.c}(i, ${laneExpr(l.val, inputs, scalarIndex)});`);
  } else lines.push(`  io.out[i] = ${laneExpr(lanes[0]!.val, inputs, scalarIndex)};`);
  lines.push("}");
  const tol = precision === "relaxed" ? ", tolerance: { ulps: 2, abs: 0.000001 }" : "";
  lines.push(`const k = kernel({ name: ${JSON.stringify(kernelName)}, precision: ${JSON.stringify(precision)}${tol}, workgroupSize: 64 }, body);`);
  lines.push("");
  // Mirrors, keyed by the owner object and the identity of its arrays.
  const inArgs = inputs.map((inp, k) => `a${k}: ${CTOR_OF[inp.kind]}`);
  lines.push("interface Mirror {");
  lines.push("  owner: unknown;");
  inputs.forEach((inp, k) => lines.push(`  a${k}: ${CTOR_OF[inp.kind]};`));
  lines.push("  capacity: number;");
  lines.push("  version: number;");
  lines.push("  io: Io;");
  lines.push(`  out: Resident<${outType}>;`);
  inputs.forEach((inp, k) => {
    if (inp.kind === "f64") lines.push(`  r${k}hi: Resident<Float32Array>;`, `  r${k}lo: Resident<Float32Array>;`);
    else lines.push(`  r${k}: Resident<${CTOR_OF[inp.kind]}>;`);
  });
  lines.push("}");
  lines.push("const mirrors: Mirror[] = [];");
  lines.push("// The library's device, handed to the kernel lane once; the GPU path runs only once the host took that device.");
  lines.push("let handed: unknown = null;");
  lines.push("let deviceOk = false;");
  lines.push("async function hand(device: any): Promise<void> {");
  lines.push("  try { await useKernelDevice(device); deviceOk = true; } catch (e) { deviceOk = false; }");
  lines.push("}");
  lines.push("");
  lines.push("function release(m: Mirror): void {");
  lines.push(`  void m.out.release();${inputs.map((inp, k) => (inp.kind === "f64" ? ` void m.r${k}hi.release(); void m.r${k}lo.release();` : ` void m.r${k}.release();`)).join("")}`);
  lines.push("}");
  lines.push("");
  lines.push(`function mirrorOf(owner: unknown, ${inArgs.join(", ")}, n: number): Mirror {`);
  lines.push("  for (let j = 0; j < mirrors.length; j++) {");
  lines.push("    const m = mirrors[j]!;");
  lines.push("    if (m.owner !== owner) continue;");
  lines.push(`    if (${inputs.map((_, k) => `m.a${k} === a${k}`).join(" && ")} && m.capacity >= n) return m;`);
  lines.push("    // New arrays or more records: drop the old residents (inputs, and an output nothing reads back).");
  lines.push("    release(m);");
  lines.push("    mirrors.splice(j, 1);");
  lines.push("    break;");
  lines.push("  }");
  const outAlloc = stride > 1 ? `new OutRecords(new ${outCtor}(n * ${stride}), n)` : `new ${outCtor}(n)`;
  const ioInit = [`out: ${outAlloc}`];
  inputs.forEach((inp, k) => {
    if (inp.kind === "f64") ioInit.push(`in_${ident(inp.name)}_hi: new Float32Array(a${k}.length)`, `in_${ident(inp.name)}_lo: new Float32Array(a${k}.length)`);
    else ioInit.push(`in_${ident(inp.name)}: a${k}`);
  });
  scalars.forEach((_, k) => ioInit.push(`s${k}_hi: 0`, `s${k}_lo: 0`));
  lines.push(`  const io: Io = { ${ioInit.join(", ")} };`);
  const res: string[] = [`out: resident(io.out, ${JSON.stringify(`${kernelName} output`)})`];
  inputs.forEach((inp, k) => {
    const f = `in_${ident(inp.name)}`;
    if (inp.kind === "f64") res.push(`r${k}hi: resident(io.${f}_hi, ${JSON.stringify(`${inp.field} hi`)})`, `r${k}lo: resident(io.${f}_lo, ${JSON.stringify(`${inp.field} lo`)})`);
    else res.push(`r${k}: resident(io.${f}, ${JSON.stringify(inp.field)})`);
  });
  lines.push(`  const m: Mirror = { owner, ${inputs.map((_, k) => `a${k}`).join(", ")}, capacity: n, version: NaN, io, ${res.join(", ")} };`);
  lines.push("  mirrors.push(m);");
  lines.push("  return m;");
  lines.push("}");
  lines.push("");
  const scalarArgs = scalars.map((_, k) => `s${k}: number`);
  lines.push("/** The loop and its upload on the device: false when they did not happen there (the caller then runs them). */");
  lines.push(`export function run(device: any, target: any, targetOffset: number, byteLength: number, n: number, owner: any, version: number, ${inputs.map((_, k) => `x${k}: any`).join(", ")}${scalarArgs.length ? ", " + scalarArgs.join(", ") : ""}): boolean {`);
  lines.push("  if (handed === null) { handed = device; void hand(device); }");
  lines.push("  if (device !== handed || !deviceOk) return false;");
  lines.push(`  if (kernelLane(${JSON.stringify(kernelName)}) === LANE_CPU) return false;`);
  lines.push(`  if (${inputs.map((inp, k) => `!(x${k} instanceof ${CTOR_OF[inp.kind]})`).join(" || ")}) return false;`);
  lines.push("  if (!(n > 0) || (n | 0) !== n) return false;");
  inputs.forEach((inp, k) => lines.push(`  const a${k} = x${k} as ${CTOR_OF[inp.kind]};`));
  lines.push(`  const m = mirrorOf(owner, ${inputs.map((_, k) => `a${k}`).join(", ")}, n);`);
  lines.push("  const io = m.io;");
  lines.push("  if (m.version !== version) {");
  inputs.forEach((inp, k) => {
    const f = `in_${ident(inp.name)}`;
    if (inp.kind === "f64") {
      lines.push(`    const hi${k} = io.${f}_hi, lo${k} = io.${f}_lo;`);
      lines.push(`    for (let e = 0; e < a${k}.length; e++) { const v = a${k}[e]!, h = Math.fround(v); hi${k}[e] = h; lo${k}[e] = Math.fround(v - h); }`);
      lines.push(`    m.r${k}hi.write(); m.r${k}lo.write();`);
    } else lines.push(`    m.r${k}.write();`);
  });
  lines.push("    m.version = version;");
  lines.push("  }");
  scalars.forEach((_, k) => lines.push(`  io.s${k}_hi = Math.fround(s${k}); io.s${k}_lo = Math.fround(s${k} - io.s${k}_hi);`));
  lines.push(`  if (!kernelAccepts(${JSON.stringify(kernelName)}, n, io)) return false;`);
  lines.push("  // Every written binding is resident: the run settles when it is submitted, and the copy is queued after it.");
  lines.push("  void k.run(n, io);");
  lines.push("  return m.out.copyTo(target, targetOffset, 0, byteLength);");
  lines.push("}");
  return lines.join("\n") + "\n";
}

/* ── the build's plan and the source rewrite ── */

interface Edit { start: number; end: number; text: string }
let edits = new Map<string, { edits: Edit[]; imports: string }>();
let modules = new Set<string>();
let lastReport: UploadKernelsReport | null = null;

export function uploadKernelsReport(): UploadKernelsReport | null { return lastReport; }
export function isUploadKernelModule(file: string): boolean { return modules.size > 0 && modules.has(norm(file)); }
export function resetUploadKernels(): void { edits = new Map(); modules = new Set(); lastReport = null; }

/** The module's text with each lowered site's loop and upload wrapped in `if (!run(...)) { … }`, or `text` itself.
 * Lines are kept (the inserted text has no line breaks); the generated modules' imports go at the end. */
export function uploadKernelSource(path: string, text: string): string {
  if (edits.size === 0) return text;
  let file: string;
  try { file = norm(realpathSync(path)); } catch { file = norm(path); }
  const e = edits.get(file);
  if (!e) return text;
  let out = text;
  for (const x of [...e.edits].sort((a, b) => b.start - a.start)) out = out.slice(0, x.start) + x.text + out.slice(x.end);
  return `${out}${out.endsWith("\n") ? "" : "\n"}${e.imports}`;
}

function packageDir(fromDir: string, name: string): string | null {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return realpathSync(candidate);
    if (dirname(dir) === dir) return null;
  }
}

/** A package's modules as an import reads them: the module its `exports` (`import`, else `default`), `module` or
 * `main` names, and every module that reaches by relative import (a bundled copy beside it is not among them). Without
 * an entry, every .js/.mjs file outside nested node_modules. */
export function packageModules(dir: string): string[] {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { exports?: unknown; module?: string; main?: string };
  const pick = (x: unknown): string | null => typeof x === "string" ? x : x && typeof x === "object" && !Array.isArray(x)
    ? pick((x as Record<string, unknown>)["wasmgc"] ?? (x as Record<string, unknown>)["import"] ?? (x as Record<string, unknown>)["default"] ?? (x as Record<string, unknown>)["."]) : null;
  const entries = new Set<string>();
  const root = pick(pkg.exports) ?? pkg.module ?? pkg.main ?? null;
  if (root) entries.add(root);
  // Subpath exports reach modules the root does not.
  if (pkg.exports && typeof pkg.exports === "object" && !Array.isArray(pkg.exports))
    for (const [k, v] of Object.entries(pkg.exports as Record<string, unknown>)) if (k.startsWith("./") && !k.includes("*")) { const e = pick(v); if (e) entries.add(e); }
  const files = new Set<string>();
  for (const e of entries) {
    const f = join(dir, e);
    if (existsSync(f) && /\.(m|c)?js$/.test(f)) for (const m of programModules(f)) files.add(m);
  }
  if (files.size > 0) return [...files].sort();
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const name of readdirSync(d)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const f = join(d, name);
      const st = statSync(f);
      if (st.isDirectory()) walk(f);
      else if (/\.(m|c)?js$/.test(name) && !name.endsWith(".min.js")) out.push(norm(f));
    }
  };
  walk(dir);
  return out.sort();
}

/** The program's modules: the entry and every module it reaches by relative import or export. */
export function programModules(entry: string): string[] {
  const t = typescript();
  const seen = new Set<string>(), out: string[] = [];
  const exts = ["", ".ts", ".tsx", ".mts", ".js", ".mjs", "/index.ts", "/index.js"];
  const visit = (file: string): void => {
    const f = norm(resolve(file));
    if (seen.has(f) || seen.size > 20000) return;
    seen.add(f);
    let text: string;
    try { text = readFileSync(f, "utf8"); } catch { return; }
    out.push(f);
    const sf = parse(f, text);
    for (const st of sf.statements) {
      const spec = (t.isImportDeclaration(st) || t.isExportDeclaration(st)) && st.moduleSpecifier && t.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : null;
      if (!spec || !spec.startsWith(".")) continue;
      const base = resolve(dirname(f), spec);
      const candidates = [...exts.map((x) => base + x), base.replace(/\.js$/, ".ts"), base.replace(/\.mjs$/, ".mts")];
      const hit = candidates.find((c) => existsSync(c) && statSync(c).isFile());
      if (hit) visit(hit);
    }
  };
  visit(entry);
  return out;
}

export interface UploadKernelsPlan { report: UploadKernelsReport; errors: string[] }

/** Scans what the entries name, writes a generated module per site to lower (beside the output), and sets the
 * rewrites the npm-static pass applies. */
export function planUploadKernels(entries: UploadKernelsEntry[], options: {
  entryPath: string; compiled: readonly string[]; outPath: string; kernelLibrary: string; versionSatisfies: (v: string, range: string) => boolean; strictMath?: boolean;
}): UploadKernelsPlan {
  resetUploadKernels();
  const errors: string[] = [], warnings: string[] = [];
  const files: { file: string; text: string; scope: string; sites: boolean }[] = [];
  const lowerScopes = new Set<string>();
  const entryDir = dirname(resolve(options.entryPath));
  shownBase = entryDir;
  const programOptIn = entries.find((e) => e.program === true);
  for (const f of programModules(options.entryPath)) files.push({ file: f, text: readFileSync(f, "utf8"), scope: "program", sites: !!programOptIn });
  if (programOptIn && (programOptIn.mode ?? "report") === "lower") lowerScopes.add("program");
  for (const [k, e] of entries.entries()) {
    if (e.program === true) continue;
    if (typeof e.package !== "string") { errors.push(`uploadKernels[${k}]: an entry names a package or "program": true`); continue; }
    if (e.mode !== undefined && e.mode !== "report" && e.mode !== "lower") { errors.push(`uploadKernels[${k}]: mode is "report" or "lower"`); continue; }
    if (!options.compiled.includes(e.package)) { warnings.push(`uploadKernels[${k}]: ${e.package} is not compiled into the module (--compile-packages); not scanned`); continue; }
    const dir = packageDir(entryDir, e.package);
    if (!dir) { warnings.push(`uploadKernels[${k}]: ${e.package} is not installed`); continue; }
    if (e.version !== undefined) {
      const version = (JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version?: string }).version ?? "";
      if (!options.versionSatisfies(version, e.version)) { warnings.push(`uploadKernels[${k}]: the installed ${e.package} ${version} is outside ${e.version}; not scanned`); continue; }
    }
    for (const f of packageModules(dir)) files.push({ file: norm(f), text: readFileSync(f, "utf8"), scope: e.package, sites: true });
    if ((e.mode ?? "report") === "lower") lowerScopes.add(e.package);
  }
  if (errors.length) return { report: { sites: [], warnings }, errors };
  const { report, plans } = scanUploadSites(files);
  report.warnings.push(...warnings);
  const lowering = plans.filter((p) => lowerScopes.has(p.parsed.scope));
  if (lowering.length && options.strictMath && lowering.some((p) => p.site.precision === "relaxed")) {
    for (const p of lowering) if (p.site.precision === "relaxed") { p.site.verdict = "refused"; p.site.reason = "a relaxed upload kernel is refused under math=strict"; }
  }
  const dir = options.outPath.replace(/\.wasm$/, "") + ".upload-kernels";
  let n = 0;
  for (const p of lowering) {
    if (p.site.verdict !== "lowerable") continue;
    const stem = ident(p.site.file.replace(/^.*\//, "").replace(/\.[^.]+$/, ""));
    const name = `upload_${stem}_${p.site.line}_${n}`;
    mkdirSync(dir, { recursive: true });
    // Relative paths between real paths: the build reads the generated module (and the library) by its real path
    // (macOS's /var is /private/var).
    const moduleFile = norm(join(realpathSync(dir), `site-${n}.ts`));
    let kernelImport = norm(relative(dirname(moduleFile), realpathSync(options.kernelLibrary)));
    if (!kernelImport.startsWith(".")) kernelImport = `./${kernelImport}`;
    writeFileSync(moduleFile, generateSiteModule(p, name, kernelImport));
    const real = norm(realpathSync(moduleFile));
    modules.add(real);
    const file = norm(realpathSync(p.parsed.file));
    const local = `__scriptw_upload_${n}`;
    const args = [p.device, p.target, p.targetOffset, p.size, p.count, p.owner, p.version, ...p.inputs.map((x) => x.name), ...p.scalars];
    const start = p.loop.getStart(p.parsed.sf), end = p.sinkStmt.end;
    const entry = edits.get(file) ?? { edits: [], imports: "" };
    entry.edits.push({ start, end: start, text: `if (!${local}(${args.join(", ")})) { ` }, { start: end, end, text: " }" });
    let spec = norm(relative(dirname(file), real));
    if (!spec.startsWith(".")) spec = `./${spec}`;
    entry.imports += `import { run as ${local} } from ${JSON.stringify(spec)};\n`;
    edits.set(file, entry);
    p.site.verdict = "lowered";
    p.site.kernel = name;
    p.site.module = norm(relative(entryDir, real));
    n++;
  }
  lastReport = report;
  return { report, errors };
}

/** A stable digest of the plan (for caches keyed on the build's inputs). */
export function uploadKernelsDigest(): string {
  return createHash("sha256").update(JSON.stringify([...edits.entries()].map(([f, e]) => [f, e.edits, e.imports]))).digest("hex").slice(0, 16);
}
