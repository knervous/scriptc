/* The kernel analysis (docs/intrinsics.md, "kernel"): which `kernel(options, (i, io) => body)` bodies of a program
 * have a WGSL form that computes what the JavaScript computes, within the kernel's declared precision class, and the
 * WGSL statements of each. It reads the program's source as written (a syntax-only parse with the 5.9.3 parser, the
 * island the substitutions pass uses), so it sees the body, its parameter annotations and the view classes they
 * name. A body outside the subset is refused with the reason and its position; the kernel then runs on the CPU.
 *
 * The subset, briefly: values are i32, u32, f32 or bool. Integer sums are exact only where truncated (`| 0`,
 * `>>> 0`, an integer store), as JavaScript's sum of 32-bit values is exact in f64 and its truncation is the wrapping
 * sum. Float arithmetic needs precision "relaxed". Reads are affine in `i` (the loader checks their range); writes
 * go to index `i` only; a written binding is read at `i` only. Loops have a literal or integer-binding bound. */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import type ts from "typescript5";
import { intrinsicPragma } from "../../ir/intrinsic-libraries.js";

const require = createRequire(import.meta.url);
let tsModule: typeof ts | undefined;
const typescript = (): typeof ts => tsModule ??= require("typescript5") as typeof ts;

export const KERNEL_REFUSAL_CODE = "SC3020";

export type WScalar = "i32" | "u32" | "f32";
export type Precision = "exact" | "relaxed";

export interface KernelRefusal {
  kernel: string;
  code: typeof KERNEL_REFUSAL_CODE;
  message: string;
  file: string;
  line: number;
  column: number;
}

export interface StructField { name: string; member: string; type: WScalar; offset: number }
export interface RecordLayout {
  /** WGSL struct name. */
  struct: string;
  stride: number;
  /** Every 32-bit field the view class declares, by offset. */
  fields: StructField[];
  /** sha256 over the canonical field list and stride. */
  hash: string;
}

/** Element index range of one read: `scale * i + [min, max]`. */
export interface AffineRead { scale: number; min: number; max: number }

export interface KernelBinding {
  name: string;
  kind: "array" | "record" | "scalar";
  /** Arrays: the element type; scalars: the uniform's type. */
  type?: WScalar;
  /** The typed array's constructor name (arrays). */
  storage?: string;
  layout?: RecordLayout;
  /** What the body does with it ("none": the WGSL leaves it out). */
  access: "none" | "read" | "read_write";
  reads: AffineRead[];
}

export interface AcceptedKernel {
  name: string;
  precision: Precision;
  tolerance: { ulps: number; abs: number };
  workgroupSize: number;
  bindings: KernelBinding[];
  /** The entry point's body statements (after the index prologue), WGSL. */
  body: string[];
  /** WGSL names: bindings (by JS name) and the uniform. */
  names: { uniform: string; params: string; bindings: Record<string, string> };
  source: { file: string; line: number };
}

export interface KernelAnalysis {
  accepted: AcceptedKernel[];
  refused: KernelRefusal[];
}

/* ── the program's syntax ── */

interface Program {
  t: typeof ts;
  files: Map<string, ts.SourceFile>;
  kernelFiles: Set<string>;
}

const TS_EXT = /\.(c|m)?ts$/;
function parseProgram(sourceTexts: ReadonlyMap<string, string>): Program {
  const t = typescript();
  const files = new Map<string, ts.SourceFile>();
  const kernelFiles = new Set<string>();
  for (const [file, text] of sourceTexts) {
    if (!/\.(c|m)?[jt]sx?$/.test(file) || file.endsWith(".d.ts")) continue;
    const pragma = intrinsicPragma(text);
    if (pragma?.library === "kernel") kernelFiles.add(file);
    files.set(file, t.createSourceFile(file, text, t.ScriptTarget.Latest, true, TS_EXT.test(file) ? t.ScriptKind.TS : t.ScriptKind.JS));
  }
  return { t, files, kernelFiles };
}

/** The file a module specifier names from `from`, among the program's files. */
function resolveSpecifier(p: Program, from: string, spec: string): string | null {
  if (spec.startsWith(".") || spec.startsWith("/")) {
    const base = resolve(dirname(from), spec);
    const candidates = [base, base.replace(/\.(m|c)?js$/, ".$1ts"), `${base}.ts`, `${base}.mts`, `${base}/index.ts`, `${base}.js`, `${base}.mjs`];
    for (const c of candidates) if (p.files.has(c)) return c;
    return null;
  }
  // A package specifier: the kernel library is recognised by its pragma wherever it is installed.
  if (/(^|\/)kernel(\.[mc]?[jt]s)?$/.test(spec) && p.kernelFiles.size === 1) return [...p.kernelFiles][0]!;
  return null;
}

/** A top-level declaration named `name` in `file`, following imports and re-exports (one hop each). */
function findDeclaration(p: Program, file: string, name: string, depth = 0): { file: string; node: ts.Node } | null {
  const t = p.t, sf = p.files.get(file);
  if (!sf || depth > 4) return null;
  for (const st of sf.statements) {
    if ((t.isClassDeclaration(st) || t.isInterfaceDeclaration(st) || t.isTypeAliasDeclaration(st) || t.isFunctionDeclaration(st)) && st.name?.text === name) return { file, node: st };
    if (t.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (t.isIdentifier(d.name) && d.name.text === name) return { file, node: d };
    if (t.isImportDeclaration(st) && t.isStringLiteral(st.moduleSpecifier) && st.importClause?.namedBindings && t.isNamedImports(st.importClause.namedBindings)) {
      for (const el of st.importClause.namedBindings.elements) {
        if (el.name.text !== name) continue;
        const target = resolveSpecifier(p, file, st.moduleSpecifier.text);
        return target ? findDeclaration(p, target, (el.propertyName ?? el.name).text, depth + 1) : null;
      }
    }
    if (t.isExportDeclaration(st) && st.moduleSpecifier && t.isStringLiteral(st.moduleSpecifier) && st.exportClause && t.isNamedExports(st.exportClause)) {
      for (const el of st.exportClause.elements) {
        if (el.name.text !== name) continue;
        const target = resolveSpecifier(p, file, st.moduleSpecifier.text);
        return target ? findDeclaration(p, target, (el.propertyName ?? el.name).text, depth + 1) : null;
      }
    }
  }
  return null;
}

/** Local names in `file` bound to the kernel library's `kernel` (named imports), and namespace imports of it. */
function kernelBindings(p: Program, file: string): { names: Set<string>; namespaces: Set<string> } {
  const t = p.t, sf = p.files.get(file)!;
  const names = new Set<string>(), namespaces = new Set<string>();
  for (const st of sf.statements) {
    if (!t.isImportDeclaration(st) || !t.isStringLiteral(st.moduleSpecifier)) continue;
    const target = resolveSpecifier(p, file, st.moduleSpecifier.text);
    if (target === null || !p.kernelFiles.has(target)) continue;
    const nb = st.importClause?.namedBindings;
    if (nb && t.isNamedImports(nb)) for (const el of nb.elements) if ((el.propertyName ?? el.name).text === "kernel") names.add(el.name.text);
    if (nb && t.isNamespaceImport(nb)) namespaces.add(nb.name.text);
  }
  return { names, namespaces };
}

/* ── refusal ── */

class Refused extends Error {
  constructor(readonly node: ts.Node, message: string) { super(message); }
}
const refuse = (node: ts.Node, message: string): never => { throw new Refused(node, message); };

/* ── view classes ── */

const DV_TYPES: Readonly<Record<string, { type: WScalar | null; size: number }>> = {
  Float32: { type: "f32", size: 4 }, Uint32: { type: "u32", size: 4 }, Int32: { type: "i32", size: 4 },
  Uint16: { type: null, size: 2 }, Int16: { type: null, size: 2 }, Uint8: { type: null, size: 1 }, Int8: { type: null, size: 1 },
  Float64: { type: null, size: 8 }, BigUint64: { type: null, size: 8 }, BigInt64: { type: null, size: 8 },
};

interface Accessor { field: string; type: WScalar | null; dvType: string; offset: number; littleEndian: boolean }
interface ViewClass { name: string; layout: RecordLayout; getters: Map<string, Accessor>; setters: Map<string, Accessor>; others: Set<string> }

const WGSL_RESERVED = new Set(("alias break case const const_assert continue continuing default diagnostic discard else enable false fn for if let loop override requires return struct switch true var while "
  + "array atomic bool f16 f32 i32 mat2x2 mat3x3 mat4x4 ptr sampler texture_2d u32 vec2 vec3 vec4 "
  + "NULL Self abstract active alignas alignof as asm asm_fragment async attribute auto await become binding_array cast catch class co_await co_return co_yield coherent column_major common compile compile_fragment concept const_cast consteval constexpr constinit crate debugger decltype delete demote demote_to_helper do dynamic_cast enum explicit export extends extern external fallthrough filter final finally friend from fxgroup get goto groupshared highp impl implements import inline instanceof interface layout lowp macro macro_rules match mediump meta mod module move mut mutable namespace new nil noexcept noinline nointerpolation noperspective null nullptr of operator package packoffset partition pass patch pixelfragment precise precision premerge priv protected pub public readonly ref regardless register reinterpret_cast require resource restrict self set shared sizeof smooth snorm static static_assert static_cast std subroutine super target template this thread_local throw trait try type typedef typeid typename typeof union unless unorm unsafe unsized use using varying virtual volatile wgsl where with writeonly yield").split(" "));
const wgslIdent = (s: string): string => (WGSL_RESERVED.has(s) || s.startsWith("__") ? `${s}_` : s);

/** The accessor of one view method: `return this.view.get<T>(i * S + O, true)` or `this.view.set<T>(i * S + O, v, true)`. */
function accessorOf(t: typeof ts, m: ts.MethodDeclaration): { kind: "get" | "set"; acc: Accessor; stride: number } | null {
  if (!m.name || !t.isIdentifier(m.name) || !m.body || m.body.statements.length !== 1) return null;
  const name = m.name.text;
  const kind = name.startsWith("get") ? "get" : name.startsWith("set") ? "set" : null;
  if (kind === null || name.length < 4) return null;
  const params = m.parameters.map((x) => (t.isIdentifier(x.name) ? x.name.text : ""));
  if (params.length !== (kind === "get" ? 1 : 2)) return null;
  const st = m.body.statements[0]!;
  const call = kind === "get" ? (t.isReturnStatement(st) ? st.expression : undefined) : (t.isExpressionStatement(st) ? st.expression : undefined);
  if (!call || !t.isCallExpression(call) || !t.isPropertyAccessExpression(call.expression)) return null;
  const target = call.expression.expression;
  if (!t.isPropertyAccessExpression(target) || target.expression.kind !== t.SyntaxKind.ThisKeyword || target.name.text !== "view") return null;
  const method = call.expression.name.text;
  const dv = new RegExp(`^${kind}(Float32|Uint32|Int32|Uint16|Int16|Uint8|Int8|Float64|BigUint64|BigInt64)$`).exec(method);
  if (!dv) return null;
  const args = call.arguments;
  if (kind === "set" && !(args[1] && t.isIdentifier(args[1]) && args[1].text === params[1])) return null;
  const le = args[kind === "get" ? 1 : 2];
  const littleEndian = le !== undefined && le.kind === t.SyntaxKind.TrueKeyword;
  // The offset: i * S + O (or i * S).
  let at = args[0]!;
  while (t.isParenthesizedExpression(at)) at = at.expression;
  let offset = 0, mul: ts.Expression = at;
  if (t.isBinaryExpression(at) && at.operatorToken.kind === t.SyntaxKind.PlusToken && t.isNumericLiteral(at.right)) { offset = Number(at.right.text); mul = at.left; }
  if (!t.isBinaryExpression(mul) || mul.operatorToken.kind !== t.SyntaxKind.AsteriskToken || !t.isIdentifier(mul.left) || mul.left.text !== params[0] || !t.isNumericLiteral(mul.right)) return null;
  const stride = Number(mul.right.text);
  const field = name.charAt(3).toLowerCase() + name.slice(4);
  return { kind, stride, acc: { field, type: DV_TYPES[dv[1]!]!.type, dvType: dv[1]!, offset, littleEndian } };
}

function viewClass(p: Program, decl: ts.ClassDeclaration): ViewClass | string {
  const t = p.t;
  const getters = new Map<string, Accessor>(), setters = new Map<string, Accessor>(), others = new Set<string>();
  let stride = 0;
  let hasView = false;
  for (const m of decl.members) {
    if (t.isPropertyDeclaration(m) && t.isIdentifier(m.name) && m.name.text === "view") hasView = true;
    if (!t.isMethodDeclaration(m) || !m.name || !t.isIdentifier(m.name)) continue;
    const a = accessorOf(t, m);
    if (a === null) { others.add(m.name.text); continue; }
    if (stride !== 0 && a.stride !== stride) return `its accessors use two record sizes (${stride} and ${a.stride} bytes)`;
    stride = a.stride;
    (a.kind === "get" ? getters : setters).set(m.name.text, a.acc);
  }
  const name = decl.name?.text ?? "View";
  if (!hasView || stride === 0) return `'${name}' is not a layout view (a class over a 'view: DataView' with constant-offset accessors)`;
  if (stride % 4 !== 0) return `'${name}' records are ${stride} bytes, not a multiple of 4`;
  const byOffset = new Map<number, StructField>();
  for (const a of [...getters.values(), ...setters.values()]) {
    if (a.type === null || a.offset % 4 !== 0 || !a.littleEndian) continue;
    const prev = byOffset.get(a.offset);
    if (prev && (prev.type !== a.type || prev.name !== a.field)) continue;
    byOffset.set(a.offset, { name: a.field, member: wgslIdent(a.field), type: a.type, offset: a.offset });
  }
  const fields = [...byOffset.values()].sort((x, y) => x.offset - y.offset).filter((f) => f.offset + 4 <= stride);
  const struct = wgslIdent(name.replace(/View$/, "") || name);
  const canonical = `${stride};` + fields.map((f) => `${f.name}:${f.type}@${f.offset}`).join(",");
  const hash = "sha256:" + createHash("sha256").update(canonical).digest("hex");
  return { name, layout: { struct, stride, fields, hash }, getters, setters, others };
}

/* ── values ── */

type V =
  | { t: "i32" | "u32" | "f32" | "bool"; code: string }
  | { t: "lit"; value: number }
  /** An exact integer wider than 32 bits (a JavaScript sum of 32-bit values): `code` is its wrapping i32 form,
   * `fcode` its f32 form (relaxed only), `bits` a bound on its magnitude. */
  | { t: "wide"; code: string; fcode: string; bits: number };

const isIntLit = (v: V): v is { t: "lit"; value: number } => v.t === "lit" && Number.isInteger(v.value) && !Object.is(v.value, -0);
const bitsOf = (v: V): number => v.t === "i32" ? 31 : v.t === "u32" ? 32 : v.t === "wide" ? v.bits : v.t === "lit" ? Math.ceil(Math.log2(Math.abs(v.value) + 1)) : 64;

function i32Lit(n: number): string {
  const x = n | 0;
  return x === -2147483648 ? "i32(-2147483647 - 1)" : x < 0 ? `(${x}i)` : `${x}i`;
}
const u32Lit = (n: number): string => `${n >>> 0}u`;
function f32Lit(n: number, node: ts.Node): string {
  const f = Math.fround(n);
  if (!Number.isFinite(f)) return refuse(node, `the constant ${n} is not a finite f32`);
  let s = String(Math.abs(f));
  if (!/[.e]/.test(s)) s += ".0";
  return f < 0 || Object.is(f, -0) ? `(-${s}f)` : `${s}f`;
}

/* ── one kernel ── */

interface Local { w: string; kind: "i32" | "u32" | "f32" | "bool" | "wide"; mutable: boolean; bits?: number; fw?: string }
interface LoopVar { w: string; min: number | null; max: number | null }
interface BindingInfo { binding: KernelBinding; w: string; view?: ViewClass; written: boolean; scalarType?: WScalar }
type Affine = { i: number; loops: Map<string, number>; c: number };

class KernelTranslator {
  private readonly t: typeof ts;
  private readonly lines: string[] = [];
  private depth = 1;
  private scopes: Map<string, Local | LoopVar>[] = [];
  private counter = 0;
  readonly widen = new Set<string>();
  private iName = "";
  private ioName: string | null = null;
  private destructured = new Map<string, string>();

  constructor(private readonly p: Program, private readonly file: string, private readonly name: string, private readonly precision: Precision,
    private readonly bindings: Map<string, BindingInfo>, widen: Set<string>, private readonly aliases: ReadonlyMap<string, string> = new Map()) {
    this.t = p.t;
    for (const w of widen) this.widen.add(w);
  }

  translate(fn: ts.ArrowFunction | ts.FunctionExpression): string[] {
    const t = this.t;
    const [pi, pio] = fn.parameters;
    if (!pi || !t.isIdentifier(pi.name)) return refuse(fn, "the body's first parameter must be the index, a plain name");
    this.iName = pi.name.text;
    if (pio) {
      if (t.isIdentifier(pio.name)) this.ioName = pio.name.text;
      else if (t.isObjectBindingPattern(pio.name)) {
        for (const el of pio.name.elements) {
          if (el.dotDotDotToken || el.initializer || !t.isIdentifier(el.name)) refuse(el, "a binding pattern element other than a plain name");
          const key = el.propertyName && t.isIdentifier(el.propertyName) ? el.propertyName.text : (el.name as ts.Identifier).text;
          this.destructured.set((el.name as ts.Identifier).text, key);
        }
      } else refuse(pio, "the bindings parameter must be a name or an object pattern");
    }
    for (const [alias, name] of this.aliases) this.destructured.set(alias, name);
    this.scopes = [new Map()];
    if (t.isBlock(fn.body)) for (const st of fn.body.statements) this.stmt(st);
    else this.exprStmt(fn.body);
    return this.lines;
  }

  /* names */

  private fresh(base: string): string { return `v_${base.replace(/[^A-Za-z0-9_]/g, "_")}_${this.counter++}`; }
  private emit(line: string): void { this.lines.push("  ".repeat(this.depth) + line); }
  private lookup(name: string): Local | LoopVar | undefined {
    for (let k = this.scopes.length - 1; k >= 0; k--) { const v = this.scopes[k]!.get(name); if (v) return v; }
    return undefined;
  }
  private isLoopVar(x: Local | LoopVar | undefined): x is LoopVar { return x !== undefined && !("kind" in x); }

  /** The binding an expression names: `io.x`, or a destructured `x`. */
  private bindingOf(e: ts.Expression): BindingInfo | null {
    const t = this.t;
    if (t.isParenthesizedExpression(e)) return this.bindingOf(e.expression);
    if (t.isPropertyAccessExpression(e) && t.isIdentifier(e.expression) && this.ioName !== null && e.expression.text === this.ioName && !this.lookup(this.ioName)) {
      const b = this.bindings.get(e.name.text);
      return b ?? refuse(e, `'${e.name.text}' is not a binding of the kernel`);
    }
    if (t.isIdentifier(e) && !this.lookup(e.text) && this.destructured.has(e.text)) return this.bindings.get(this.destructured.get(e.text)!) ?? null;
    return null;
  }

  private relaxed(node: ts.Node, what: string): void {
    if (this.precision !== "relaxed") refuse(node, `${what} needs precision: "relaxed" (an exact kernel is integer and bit work)`);
  }

  /* conversions */

  private asI32(v: V, node: ts.Node): string {
    switch (v.t) {
      case "i32": return v.code;
      case "u32": return `bitcast<i32>(${v.code})`;
      case "wide": return v.code;
      case "lit": if (Number.isFinite(v.value)) { this.litIntCheck(v.value, node); return i32Lit(v.value); } return refuse(node, `the constant ${v.value} as an integer`);
      case "f32": this.relaxed(node, "a float converted to an integer"); return `i32(${v.code})`;
      case "bool": return refuse(node, "a boolean used as a number");
    }
  }
  private asU32(v: V, node: ts.Node): string {
    switch (v.t) {
      case "u32": return v.code;
      case "i32": case "wide": return `bitcast<u32>(${v.code})`;
      case "lit": this.litIntCheck(v.value, node); return u32Lit(v.value);
      case "f32": this.relaxed(node, "a float converted to an integer"); return `u32(${v.code})`;
      case "bool": return refuse(node, "a boolean used as a number");
    }
  }
  private asF32(v: V, node: ts.Node): string {
    switch (v.t) {
      case "f32": return v.code;
      case "i32": case "u32": this.relaxed(node, "an integer converted to f32"); return `f32(${v.code})`;
      case "wide": this.relaxed(node, "an integer converted to f32"); return v.fcode;
      case "lit": this.relaxed(node, "f32 arithmetic"); return f32Lit(v.value, node);
      case "bool": return refuse(node, "a boolean used as a number");
    }
  }
  private litIntCheck(n: number, node: ts.Node): void {
    if (!Number.isInteger(n) || Math.abs(n) > 2 ** 32) refuse(node, `the constant ${n} where a 32-bit integer is needed`);
  }
  private asBool(v: V, node: ts.Node): string {
    if (v.t === "bool") return v.code;
    return refuse(node, "a number used as a condition (compare it explicitly)");
  }
  private isFloat(v: V): boolean { return v.t === "f32" || (v.t === "lit" && !isIntLit(v)); }

  /* expressions */

  expr(e: ts.Expression): V {
    const t = this.t;
    if (t.isParenthesizedExpression(e)) { const v = this.expr(e.expression); return v.t === "lit" ? v : v.t === "wide" ? v : { t: v.t, code: `(${v.code})` }; }
    if (t.isNumericLiteral(e)) return { t: "lit", value: Number(e.text) };
    if (e.kind === t.SyntaxKind.TrueKeyword || e.kind === t.SyntaxKind.FalseKeyword) return { t: "bool", code: e.kind === t.SyntaxKind.TrueKeyword ? "true" : "false" };
    if (t.isIdentifier(e)) return this.ident(e);
    if (t.isPrefixUnaryExpression(e)) return this.unary(e);
    if (t.isBinaryExpression(e)) return this.binary(e);
    if (t.isConditionalExpression(e)) return this.ternary(e);
    if (t.isElementAccessExpression(e)) return this.arrayRead(e);
    if (t.isCallExpression(e)) return this.call(e);
    if (t.isPropertyAccessExpression(e)) {
      if (e.name.text === "length") {
        const b = this.bindingOf(e.expression);
        if (b && b.binding.kind !== "scalar") return { t: "i32", code: `i32(arrayLength(&${b.w}))` };
      }
      const b = this.bindingOf(e);
      if (b && b.binding.kind === "scalar") return this.scalar(b, e);
      return refuse(e, "a property read outside the kernel's bindings");
    }
    if (t.isNonNullExpression(e) || t.isAsExpression(e) || t.isTypeAssertionExpression(e) || t.isSatisfiesExpression(e)) return this.expr(e.expression);
    return refuse(e, `${t.SyntaxKind[e.kind]} is not in the WGSL subset`);
  }

  private scalar(b: BindingInfo, node: ts.Node): V {
    b.binding.access = "read";
    const ty = b.scalarType!;
    if (ty === "f32") this.relaxed(node, "a number binding (f32 on the GPU)");
    return { t: ty, code: `${this.uniformName()}.${b.w}` };
  }
  uniformName(): string { return `${this.name}_p`; }

  private ident(e: ts.Identifier): V {
    const name = e.text;
    const local = this.lookup(name);
    if (this.isLoopVar(local)) return { t: "i32", code: local.w };
    if (local) {
      if (local.kind === "wide") return { t: "wide", code: local.w, fcode: local.fw ?? `f32(${local.w})`, bits: local.bits! };
      return { t: local.kind, code: local.w };
    }
    if (name === this.iName) return { t: "i32", code: "i" };
    if (this.destructured.has(name)) {
      const b = this.bindings.get(this.destructured.get(name)!);
      if (b && b.binding.kind === "scalar") return this.scalar(b, e);
      return refuse(e, `'${name}' is an array or view binding used as a value`);
    }
    if (name === "undefined" || name === "NaN" || name === "Infinity") return refuse(e, `'${name}' is not in the WGSL subset`);
    // A module-level const with a number literal initializer.
    const decl = findDeclaration(this.p, this.file, name);
    if (decl && this.t.isVariableDeclaration(decl.node) && decl.node.initializer && (decl.node.parent.flags & this.t.NodeFlags.Const)) {
      const n = constNumber(this.t, decl.node.initializer);
      if (n !== null) return { t: "lit", value: n };
    }
    return refuse(e, `the body captures '${name}' from outside the kernel (pass it as a binding)`);
  }

  private unary(e: ts.PrefixUnaryExpression): V {
    const t = this.t, K = t.SyntaxKind;
    if (e.operator === K.PlusPlusToken || e.operator === K.MinusMinusToken) return refuse(e, "an increment inside an expression");
    const v = this.expr(e.operand);
    if (e.operator === K.ExclamationToken) return { t: "bool", code: `!(${this.asBool(v, e)})` };
    if (e.operator === K.PlusToken) { if (v.t === "bool") refuse(e, "unary + of a boolean"); return v; }
    if (e.operator === K.TildeToken) return v.t === "lit" ? { t: "lit", value: ~v.value } : { t: "i32", code: `(~${this.asI32(v, e)})` };
    if (e.operator === K.MinusToken) {
      if (v.t === "lit") return { t: "lit", value: -v.value };
      if (v.t === "f32") return { t: "f32", code: `(-${v.code})` };
      if (v.t === "bool") return refuse(e, "unary - of a boolean");
      return { t: "wide", code: `(-${this.asI32(v, e)})`, fcode: this.precision === "relaxed" ? `(-${this.asF32(v, e)})` : "", bits: bitsOf(v) + 1 };
    }
    return refuse(e, "this unary operator is not in the WGSL subset");
  }

  private binary(e: ts.BinaryExpression): V {
    const t = this.t, K = t.SyntaxKind, op = e.operatorToken.kind;
    if (op === K.EqualsToken || (op >= K.FirstCompoundAssignment && op <= K.LastCompoundAssignment)) return refuse(e, "an assignment inside an expression");
    if (op === K.CommaToken) return refuse(e, "the comma operator");
    if (op === K.AmpersandAmpersandToken || op === K.BarBarToken) {
      const a = this.expr(e.left), b = this.expr(e.right);
      return { t: "bool", code: `(${this.asBool(a, e.left)} ${op === K.AmpersandAmpersandToken ? "&&" : "||"} ${this.asBool(b, e.right)})` };
    }
    return this.binop(op, this.expr(e.left), this.expr(e.right), e);
  }

  binop(op: ts.SyntaxKind, a: V, b: V, node: ts.Node): V {
    const K = this.t.SyntaxKind;
    const fold = (f: (x: number, y: number) => number): V | null => (a.t === "lit" && b.t === "lit" ? { t: "lit", value: f(a.value, b.value) } : null);
    const relaxedMode = this.precision === "relaxed";
    const floatOp = (sym: string): V => ({ t: "f32", code: `(${this.asF32(a, node)} ${sym} ${this.asF32(b, node)})` });
    const wide = (sym: string, bits: number): V => {
      if (bits > 53) return relaxedMode ? floatOp(sym) : refuse(node, "integer arithmetic that can exceed 2^53 (truncate with | 0 first)");
      return { t: "wide", code: `(${this.asI32(a, node)} ${sym} ${this.asI32(b, node)})`, fcode: relaxedMode ? `(${this.asF32(a, node)} ${sym} ${this.asF32(b, node)})` : "", bits };
    };
    switch (op) {
      case K.PlusToken: case K.MinusToken: {
        const sym = op === K.PlusToken ? "+" : "-";
        const f = fold((x, y) => (sym === "+" ? x + y : x - y)); if (f) return f;
        if (a.t === "bool" || b.t === "bool") return refuse(node, "arithmetic on a boolean");
        if (this.isFloat(a) || this.isFloat(b)) return floatOp(sym);
        return wide(sym, Math.max(bitsOf(a), bitsOf(b)) + 1);
      }
      case K.AsteriskToken: {
        const f = fold((x, y) => x * y); if (f) return f;
        if (a.t === "bool" || b.t === "bool") return refuse(node, "arithmetic on a boolean");
        if (this.isFloat(a) || this.isFloat(b)) return floatOp("*");
        const lit = isIntLit(a) ? a : isIntLit(b) ? b : null;
        if (lit !== null && Math.abs(lit.value) <= 2 ** 21) return wide("*", bitsOf(a) + bitsOf(b));
        return relaxedMode ? floatOp("*") : refuse(node, "an integer product that can round in JavaScript (use Math.imul)");
      }
      case K.SlashToken: {
        const f = fold((x, y) => x / y); if (f) return f;
        this.relaxed(node, "division");
        return floatOp("/");
      }
      case K.PercentToken: {
        const f = fold((x, y) => x % y); if (f) return f;
        if (this.isFloat(a) || this.isFloat(b) || a.t === "wide") {
          if (a.t === "wide" && !relaxedMode) return refuse(node, "% of an untruncated integer sum (truncate with | 0 first)");
          return floatOp("%");
        }
        if (!isIntLit(b) || b.value === 0 || b.value === -1) return relaxedMode ? floatOp("%") : refuse(node, "integer % by anything but a non-zero constant other than -1");
        if (a.t === "i32") return { t: "i32", code: `(${a.code} % ${i32Lit(b.value)})` };
        if (a.t === "u32" && b.value > 0) return { t: "u32", code: `(${a.code} % ${u32Lit(b.value)})` };
        return refuse(node, "this integer %");
      }
      case K.AmpersandToken: case K.BarToken: case K.CaretToken: {
        const sym = op === K.AmpersandToken ? "&" : op === K.BarToken ? "|" : "^";
        const f = fold((x, y) => (sym === "&" ? x & y : sym === "|" ? x | y : x ^ y)); if (f) return f;
        return { t: "i32", code: `(${this.asI32(a, node)} ${sym} ${this.asI32(b, node)})` };
      }
      case K.LessThanLessThanToken: case K.GreaterThanGreaterThanToken: {
        const sym = op === K.LessThanLessThanToken ? "<<" : ">>";
        const f = fold((x, y) => (sym === "<<" ? x << y : x >> y)); if (f) return f;
        return { t: "i32", code: `(${this.asI32(a, node)} ${sym} (${this.asU32(b, node)} & 31u))` };
      }
      case K.GreaterThanGreaterThanGreaterThanToken: {
        const f = fold((x, y) => x >>> y); if (f) return f;
        return { t: "u32", code: `(${this.asU32(a, node)} >> (${this.asU32(b, node)} & 31u))` };
      }
      case K.LessThanToken: case K.LessThanEqualsToken: case K.GreaterThanToken: case K.GreaterThanEqualsToken:
      case K.EqualsEqualsEqualsToken: case K.EqualsEqualsToken: case K.ExclamationEqualsEqualsToken: case K.ExclamationEqualsToken: {
        const sym = { [K.LessThanToken]: "<", [K.LessThanEqualsToken]: "<=", [K.GreaterThanToken]: ">", [K.GreaterThanEqualsToken]: ">=",
          [K.EqualsEqualsEqualsToken]: "==", [K.EqualsEqualsToken]: "==", [K.ExclamationEqualsEqualsToken]: "!=", [K.ExclamationEqualsToken]: "!=" }[op as number]!;
        if (a.t === "lit" && b.t === "lit") return { t: "bool", code: String(new Function("a", "b", `return a ${sym} b`)(a.value, b.value)) };
        if (a.t === "bool" && b.t === "bool" && (sym === "==" || sym === "!=")) return { t: "bool", code: `(${a.code} ${sym} ${b.code})` };
        if (a.t === "bool" || b.t === "bool") return refuse(node, "a comparison of a boolean with a number");
        if (this.isFloat(a) || this.isFloat(b)) return { t: "bool", code: `(${this.asF32(a, node)} ${sym} ${this.asF32(b, node)})` };
        if (a.t === "wide" || b.t === "wide") {
          if (!relaxedMode) return refuse(node, "a comparison of an untruncated integer sum (truncate with | 0 first)");
          return { t: "bool", code: `(${this.asF32(a, node)} ${sym} ${this.asF32(b, node)})` };
        }
        const ty = a.t === "lit" ? b.t : a.t;
        const other = a.t === "lit" ? a : b.t === "lit" ? b : null;
        if (other === null && a.t !== b.t) return refuse(node, "a comparison of a signed and an unsigned integer");
        if (other !== null) {
          if (!isIntLit(other)) return refuse(node, "a comparison of an integer with a fraction");
          const inRange = ty === "i32" ? other.value >= -(2 ** 31) && other.value < 2 ** 31 : other.value >= 0 && other.value < 2 ** 32;
          if (!inRange) return refuse(node, `a comparison of a ${ty} with ${other.value}, outside its range`);
        }
        const code = (v: V) => (ty === "i32" ? this.asI32(v, node) : this.asU32(v, node));
        return { t: "bool", code: `(${code(a)} ${sym} ${code(b)})` };
      }
      default: return refuse(node, `the operator '${this.t.tokenToString(op) ?? op}' is not in the WGSL subset`);
    }
  }

  private ternary(e: ts.ConditionalExpression): V {
    const c = this.asBool(this.expr(e.condition), e.condition);
    const a = this.expr(e.whenTrue), b = this.expr(e.whenFalse);
    const join = this.joinType(a, b, e);
    const code = (v: V) => this.convert(v, join, e);
    return { t: join, code: `select(${code(b)}, ${code(a)}, ${c})` };
  }

  private joinType(a: V, b: V, node: ts.Node): "i32" | "u32" | "f32" | "bool" {
    if (a.t === "bool" || b.t === "bool") { if (a.t !== b.t) refuse(node, "a select of a boolean and a number"); return "bool"; }
    if (this.isFloat(a) || this.isFloat(b) || a.t === "wide" || b.t === "wide") { this.relaxed(node, "a float select"); return "f32"; }
    if (a.t === "lit" && b.t === "lit") return "i32";
    const ty = a.t === "lit" ? b.t : a.t;
    if (b.t !== "lit" && a.t !== "lit" && a.t !== b.t) return refuse(node, "a select of a signed and an unsigned integer");
    return ty as "i32" | "u32";
  }

  convert(v: V, to: "i32" | "u32" | "f32" | "bool", node: ts.Node): string {
    return to === "i32" ? this.asI32(v, node) : to === "u32" ? this.asU32(v, node) : to === "f32" ? this.asF32(v, node) : this.asBool(v, node);
  }

  /** An index expression as an affine form over `i` and loop counters. */
  private affine(e: ts.Expression): Affine {
    const t = this.t, K = t.SyntaxKind;
    const lin = (x: ts.Expression): Affine => {
      while (t.isParenthesizedExpression(x)) x = x.expression;
      if (t.isNumericLiteral(x)) { const n = Number(x.text); if (!Number.isInteger(n)) refuse(x, "a fractional index"); return { i: 0, loops: new Map(), c: n }; }
      if (t.isIdentifier(x)) {
        const local = this.lookup(x.text);
        if (this.isLoopVar(local)) return { i: 0, loops: new Map([[x.text, 1]]), c: 0 };
        if (!local && x.text === this.iName) return { i: 1, loops: new Map(), c: 0 };
        const v = local ? null : this.tryConst(x);
        if (v !== null) return { i: 0, loops: new Map(), c: v };
        return refuse(x, `the index uses '${x.text}', so it is not affine in ${this.iName}`);
      }
      if (t.isPrefixUnaryExpression(x) && x.operator === K.MinusToken) return scale(lin(x.operand), -1);
      if (t.isBinaryExpression(x)) {
        const op = x.operatorToken.kind;
        if (op === K.PlusToken || op === K.MinusToken) return add(lin(x.left), scale(lin(x.right), op === K.PlusToken ? 1 : -1));
        if (op === K.AsteriskToken) {
          const l = lin(x.left), r = lin(x.right);
          if (isConst(l)) return scale(r, l.c);
          if (isConst(r)) return scale(l, r.c);
          return refuse(x, "an index product of two variables is not affine");
        }
        if (op === K.BarToken && t.isNumericLiteral(x.right) && Number(x.right.text) === 0) return lin(x.left);
      }
      if (t.isElementAccessExpression(x) || t.isCallExpression(x)) return refuse(x, `an index read from storage (a gather) is not affine in ${this.iName}`);
      return refuse(x, `the index is not affine in ${this.iName}`);
    };
    const isConst = (a: Affine) => a.i === 0 && a.loops.size === 0;
    const scale = (a: Affine, k: number): Affine => ({ i: a.i * k, loops: new Map([...a.loops].map(([n, c]) => [n, c * k])), c: a.c * k });
    const add = (a: Affine, b: Affine): Affine => {
      const loops = new Map(a.loops);
      for (const [n, c] of b.loops) loops.set(n, (loops.get(n) ?? 0) + c);
      return { i: a.i + b.i, loops, c: a.c + b.c };
    };
    return lin(e);
  }
  private tryConst(x: ts.Identifier): number | null {
    const decl = findDeclaration(this.p, this.file, x.text);
    if (decl && this.t.isVariableDeclaration(decl.node) && decl.node.initializer && (decl.node.parent.flags & this.t.NodeFlags.Const)) return constNumber(this.t, decl.node.initializer);
    return null;
  }

  /** Records one read of `b` at `index` and returns the WGSL index. */
  private readIndex(b: BindingInfo, index: ts.Expression, node: ts.Node): string {
    const a = this.affine(index);
    let min = a.c, max = a.c;
    for (const [name, coeff] of a.loops) {
      const lv = this.lookup(name) as LoopVar;
      if (lv.min === null || lv.max === null) return refuse(index, `the index uses the loop counter '${name}', whose bound is not a constant`);
      const lo = coeff * lv.min, hi = coeff * lv.max;
      min += Math.min(lo, hi); max += Math.max(lo, hi);
    }
    if (b.written && !(a.i === 1 && a.loops.size === 0 && a.c === 0)) return refuse(node, `the kernel writes '${b.binding.name}' and reads it at another index than ${this.iName} (another invocation may be writing it)`);
    if (!b.binding.reads.some((r) => r.scale === a.i && r.min === min && r.max === max)) b.binding.reads.push({ scale: a.i, min, max });
    if (b.binding.access === "none") b.binding.access = "read";
    return `u32(${this.asI32(this.expr(index), index)})`;
  }
  private writeIndex(b: BindingInfo, index: ts.Expression): string {
    const a = this.affine(index);
    if (!(a.i === 1 && a.loops.size === 0 && a.c === 0)) return refuse(index, `a write to '${b.binding.name}' at another index than ${this.iName} (invocations must write disjoint slots)`);
    b.binding.access = "read_write";
    return "u32(i)";
  }

  private arrayRead(e: ts.ElementAccessExpression): V {
    const b = this.bindingOf(e.expression);
    if (!b || b.binding.kind !== "array") return refuse(e, "an element read of something other than a typed-array binding");
    const at = this.readIndex(b, e.argumentExpression, e);
    return { t: b.binding.type!, code: `${b.w}[${at}]` };
  }

  private call(e: ts.CallExpression): V {
    const t = this.t;
    const callee = e.expression;
    if (t.isPropertyAccessExpression(callee) && t.isIdentifier(callee.expression) && callee.expression.text === "Math" && !this.lookup("Math")) return this.math(callee.name.text, e);
    if (t.isPropertyAccessExpression(callee)) {
      const b = this.bindingOf(callee.expression);
      if (b && b.binding.kind === "record") {
        const method = callee.name.text;
        const acc = b.view!.getters.get(method);
        if (!acc) return refuse(e, b.view!.setters.has(method) ? `'${method}' used as a value` : `'${b.view!.name}.${method}' is not a 32-bit field accessor`);
        if (acc.type === null) return refuse(e, `'${acc.field}' is a ${acc.dvType} field; WGSL has no storage type of that size`);
        if (!acc.littleEndian) return refuse(e, `'${acc.field}' is read big-endian`);
        if (e.arguments.length !== 1) return refuse(e, `'${method}' takes the record index`);
        const at = this.readIndex(b, e.arguments[0]!, e);
        return { t: acc.type, code: `${b.w}[${at}].${this.member(b, acc, e)}` };
      }
    }
    return refuse(e, `the call '${callee.getText()}' is not in the WGSL subset`);
  }
  private member(b: BindingInfo, acc: Accessor, node: ts.Node): string {
    const f = b.view!.layout.fields.find((x) => x.offset === acc.offset && x.name === acc.field);
    return f ? f.member : refuse(node, `'${acc.field}' is not a 32-bit field at a 4-byte offset`);
  }

  private math(name: string, e: ts.CallExpression): V {
    const args = e.arguments.map((a) => this.expr(a));
    const n = args.length;
    const need = (k: number) => { if (n !== k) refuse(e, `Math.${name} with ${n} arguments`); };
    const f32 = (k: number) => this.asF32(args[k]!, e.arguments[k]!);
    const allInt = args.every((a) => a.t === "i32" || a.t === "u32" || isIntLit(a));
    const intTy = (): "i32" | "u32" => {
      const tys = new Set(args.filter((a) => a.t !== "lit").map((a) => a.t));
      if (tys.size > 1) refuse(e, `Math.${name} of a signed and an unsigned integer`);
      return (tys.values().next().value as "i32" | "u32" | undefined) ?? "i32";
    };
    switch (name) {
      case "imul": need(2); return { t: "i32", code: `(${this.asI32(args[0]!, e)} * ${this.asI32(args[1]!, e)})` };
      case "clz32": need(1); return { t: "i32", code: `i32(countLeadingZeros(${this.asU32(args[0]!, e)}))` };
      case "fround": need(1);
        if (args[0]!.t === "lit") return { t: "lit", value: Math.fround(args[0]!.value) };
        return { t: "f32", code: f32(0) };
      case "min": case "max":
        if (n < 1) refuse(e, `Math.${name} with no arguments`);
        if (allInt) { const ty = intTy(); return { t: ty, code: args.map((a, k) => this.convert(a, ty, e.arguments[k]!)).reduce((x, y) => `${name}(${x}, ${y})`) }; }
        this.relaxed(e, `Math.${name} of floats`);
        return { t: "f32", code: args.map((_, k) => f32(k)).reduce((x, y) => `${name}(${x}, ${y})`) };
      case "abs": need(1);
        if (args[0]!.t === "i32") return { t: "wide", code: `abs(${args[0]!.code})`, fcode: this.precision === "relaxed" ? `abs(f32(${args[0]!.code}))` : "", bits: 32 };
        if (args[0]!.t === "u32") return args[0]!;
        this.relaxed(e, "Math.abs of a float"); return { t: "f32", code: `abs(${f32(0)})` };
      case "floor": case "ceil": case "trunc": case "round": need(1);
        if (args[0]!.t === "i32" || args[0]!.t === "u32") return args[0]!;
        this.relaxed(e, `Math.${name} of a float`);
        return { t: "f32", code: name === "round" ? `floor(${f32(0)} + 0.5f)` : `${name}(${f32(0)})` };
      case "sign": need(1);
        if (args[0]!.t === "i32") return { t: "i32", code: `sign(${args[0]!.code})` };
        this.relaxed(e, "Math.sign of a float"); return { t: "f32", code: `sign(${f32(0)})` };
      case "sqrt": case "sin": case "cos": case "tan": case "exp": case "log": case "atan": case "asin": case "acos": case "tanh":
        need(1); this.relaxed(e, `Math.${name}`); return { t: "f32", code: `${name}(${f32(0)})` };
      case "pow": case "atan2": need(2); this.relaxed(e, `Math.${name}`); return { t: "f32", code: `${name}(${f32(0)}, ${f32(1)})` };
      case "hypot": need(2); this.relaxed(e, "Math.hypot"); return { t: "f32", code: `length(vec2<f32>(${f32(0)}, ${f32(1)}))` };
      default: return refuse(e, `Math.${name} is not in the WGSL subset`);
    }
  }

  /* statements */

  private stmt(s: ts.Statement): void {
    const t = this.t;
    if (t.isBlock(s)) { this.block(s.statements); return; }
    if (t.isEmptyStatement(s)) return;
    if (t.isVariableStatement(s)) { this.varDecl(s.declarationList); return; }
    if (t.isExpressionStatement(s)) { this.exprStmt(s.expression); return; }
    if (t.isIfStatement(s)) {
      const c = this.asBool(this.expr(s.expression), s.expression);
      this.emit(`if (${c}) {`); this.nested(s.thenStatement);
      if (s.elseStatement) { this.emit("} else {"); this.nested(s.elseStatement); }
      this.emit("}");
      return;
    }
    if (t.isForStatement(s)) { this.forLoop(s); return; }
    if (t.isReturnStatement(s)) { if (s.expression) refuse(s, "a kernel body returns no value"); this.emit("return;"); return; }
    if (t.isBreakStatement(s) || t.isContinueStatement(s)) {
      if (s.label) refuse(s, "a labelled jump");
      this.emit(t.isBreakStatement(s) ? "break;" : "continue;"); return;
    }
    refuse(s, `${t.SyntaxKind[s.kind]} is not in the WGSL subset`);
  }
  private block(sts: readonly ts.Statement[]): void {
    this.emit("{"); this.depth++; this.scopes.push(new Map());
    for (const st of sts) this.stmt(st);
    this.scopes.pop(); this.depth--; this.emit("}");
  }
  private nested(s: ts.Statement): void {
    this.depth++; this.scopes.push(new Map());
    if (this.t.isBlock(s)) for (const st of s.statements) this.stmt(st); else this.stmt(s);
    this.scopes.pop(); this.depth--;
  }

  private varDecl(list: ts.VariableDeclarationList): void {
    const t = this.t;
    const mutable = !(list.flags & t.NodeFlags.Const);
    if (!(list.flags & (t.NodeFlags.Const | t.NodeFlags.Let))) refuse(list, "var declarations (use let or const)");
    for (const d of list.declarations) {
      if (!t.isIdentifier(d.name)) return refuse(d, "a destructuring declaration");
      if (!d.initializer) return refuse(d, "a declaration without an initializer");
      const name = d.name.text, w = this.fresh(name);
      if (this.scopes.length === 1 && this.aliases.has(name) && !mutable) continue; // `const p = io.ps`: an alias of the binding
      const v = this.expr(d.initializer);
      let kind: Local["kind"];
      if (v.t === "lit") kind = this.widen.has(name) || !isIntLit(v) ? "f32" : "i32";
      else if (v.t === "wide") kind = mutable ? (this.precision === "relaxed" ? "f32" : refuse(d, `'${name}' starts as an untruncated integer sum; write (a + b) | 0`)) : "wide";
      else kind = v.t;
      if (this.widen.has(name) && (kind === "i32" || kind === "u32")) kind = "f32";
      if (kind === "f32" && v.t !== "f32") this.relaxed(d, "an f32 local");
      if (kind === "wide" && v.t === "wide") {
        this.emit(`let ${w} = ${v.code};`);
        let fw: string | undefined;
        if (this.precision === "relaxed") { fw = `${w}_f`; this.emit(`let ${fw} = ${v.fcode};`); }
        this.scopes[this.scopes.length - 1]!.set(name, { w, kind: "wide", mutable: false, bits: v.bits, ...(fw ? { fw } : {}) });
        continue;
      }
      const code = this.convert(v, kind as "i32" | "u32" | "f32" | "bool", d.initializer);
      this.emit(mutable ? `var ${w}: ${kind} = ${code};` : `let ${w}: ${kind} = ${code};`);
      this.scopes[this.scopes.length - 1]!.set(name, { w, kind, mutable });
    }
  }

  private exprStmt(e: ts.Expression): void {
    const t = this.t, K = t.SyntaxKind;
    while (t.isParenthesizedExpression(e)) e = e.expression;
    if (t.isVoidExpression(e)) { this.exprStmt(e.expression); return; }
    if (t.isBinaryExpression(e) && (e.operatorToken.kind === K.EqualsToken || (e.operatorToken.kind >= K.FirstCompoundAssignment && e.operatorToken.kind <= K.LastCompoundAssignment))) {
      const compound = e.operatorToken.kind === K.EqualsToken ? null : COMPOUND(t)[e.operatorToken.kind];
      if (compound === undefined) return void refuse(e, "this compound assignment");
      this.assign(e.left, (cur) => (compound === null ? this.expr(e.right) : this.binop(compound, cur(), this.expr(e.right), e)), e);
      return;
    }
    if ((t.isPostfixUnaryExpression(e) || t.isPrefixUnaryExpression(e)) && (e.operator === K.PlusPlusToken || e.operator === K.MinusMinusToken)) {
      const op = e.operator === K.PlusPlusToken ? K.PlusToken : K.MinusToken;
      this.assign(e.operand, (cur) => this.binop(op, cur(), { t: "lit", value: 1 }, e), e);
      return;
    }
    if (t.isCallExpression(e) && t.isPropertyAccessExpression(e.expression)) {
      const b = this.bindingOf(e.expression.expression);
      const method = e.expression.name.text;
      if (b && b.binding.kind === "record" && b.view!.setters.has(method)) {
        const acc = b.view!.setters.get(method)!;
        if (acc.type === null) return void refuse(e, `'${acc.field}' is a ${acc.dvType} field; WGSL has no storage type of that size`);
        if (!acc.littleEndian) return void refuse(e, `'${acc.field}' is written big-endian`);
        if (e.arguments.length !== 2) return void refuse(e, `'${method}' takes the record index and the value`);
        const at = this.writeIndex(b, e.arguments[0]!);
        const v = this.expr(e.arguments[1]!);
        this.emit(`${b.w}[${at}].${this.member(b, acc, e)} = ${this.storeValue(v, acc.type, e.arguments[1]!)};`);
        return;
      }
    }
    refuse(e, "an expression statement other than an assignment or a record setter");
  }

  /** The value an integer or f32 store receives: JavaScript applies ToInt32/ToUint32 or rounds to f32 at the store. */
  private storeValue(v: V, ty: WScalar, node: ts.Node): string {
    if (ty === "f32") { this.relaxed(node, "an f32 store"); return this.asF32(v, node); }
    if (v.t === "f32") this.relaxed(node, "a float stored as an integer");
    return ty === "i32" ? this.asI32(v, node) : this.asU32(v, node);
  }

  private assign(target: ts.Expression, value: (current: () => V) => V, node: ts.Node): void {
    const t = this.t;
    if (t.isIdentifier(target)) {
      const local = this.lookup(target.text);
      if (this.isLoopVar(local)) return void refuse(node, `the body assigns the loop counter '${target.text}'`);
      if (!local) return void refuse(node, `an assignment to '${target.text}', which is not a local of the body`);
      if (!local.mutable) return void refuse(node, `an assignment to the const '${target.text}'`);
      const v = value(() => ({ t: local.kind as "i32", code: local.w }));
      if (v.t === "wide" && local.kind !== "f32") {
        if (this.precision === "relaxed") { this.widen.add(target.text); throw new Widen(); }
        return void refuse(node, `an untruncated integer sum assigned to '${target.text}' (JavaScript keeps it exact; write (a + b) | 0)`);
      }
      if (v.t === "f32" && local.kind !== "f32") {
        if (this.precision === "relaxed" && (local.kind === "i32" || local.kind === "u32")) { this.widen.add(target.text); throw new Widen(); }
        return void refuse(node, `an f32 value assigned to the ${local.kind} '${target.text}'`);
      }
      if ((v.t === "i32" || v.t === "u32") && local.kind !== v.t && local.kind !== "f32") return void refuse(node, `a ${v.t} assigned to the ${local.kind} '${target.text}'`);
      this.emit(`${local.w} = ${this.convert(v, local.kind as "i32", node)};`);
      return;
    }
    if (t.isElementAccessExpression(target)) {
      const b = this.bindingOf(target.expression);
      if (!b || b.binding.kind !== "array") return void refuse(node, "an element write to something other than a typed-array binding");
      const at = this.writeIndex(b, target.argumentExpression);
      const v = value(() => ({ t: b.binding.type!, code: `${b.w}[${at}]` }));
      this.emit(`${b.w}[${at}] = ${this.storeValue(v, b.binding.type!, node)};`);
      return;
    }
    refuse(node, "an assignment to something other than a local or a binding element");
  }

  private forLoop(s: ts.ForStatement): void {
    const t = this.t, K = t.SyntaxKind;
    const init = s.initializer;
    if (!init || !t.isVariableDeclarationList(init) || init.declarations.length !== 1 || !(init.flags & t.NodeFlags.Let)) return void refuse(s, "a loop without one 'let' counter");
    const d = init.declarations[0]!;
    if (!t.isIdentifier(d.name) || !d.initializer) return void refuse(s, "a loop counter without an initializer");
    const k = d.name.text;
    const start = this.expr(d.initializer);
    const cond = s.condition;
    if (!cond || !t.isBinaryExpression(cond) || !t.isIdentifier(cond.left) || cond.left.text !== k || (cond.operatorToken.kind !== K.LessThanToken && cond.operatorToken.kind !== K.LessThanEqualsToken))
      return void refuse(s, `a loop whose condition is not '${k} < bound'`);
    const inc = s.incrementor;
    const steps = inc && (((t.isPostfixUnaryExpression(inc) || t.isPrefixUnaryExpression(inc)) && inc.operator === K.PlusPlusToken && t.isIdentifier(inc.operand) && inc.operand.text === k)
      || (t.isBinaryExpression(inc) && inc.operatorToken.kind === K.PlusEqualsToken && t.isIdentifier(inc.left) && inc.left.text === k && t.isNumericLiteral(inc.right) && inc.right.text === "1"));
    if (!steps) return void refuse(s, `a loop whose step is not '${k}++'`);
    if (assignsName(t, s.statement, k)) return void refuse(s, `the loop body assigns its counter '${k}'`);
    const bound = this.expr(cond.right);
    if (!(bound.t === "i32" || isIntLit(bound))) return void refuse(cond.right, "a loop bound that is not an integer constant or an integer binding");
    if (!(start.t === "i32" || isIntLit(start))) return void refuse(d.initializer, "a loop start that is not an integer");
    const incl = cond.operatorToken.kind === K.LessThanEqualsToken;
    const lo = isIntLit(start) ? start.value : null;
    const hi = isIntLit(bound) ? bound.value - (incl ? 0 : 1) : null;
    const w = this.fresh(k);
    this.emit(`for (var ${w}: i32 = ${this.asI32(start, d)}; ${w} ${incl ? "<=" : "<"} ${this.asI32(bound, cond.right)}; ${w} = ${w} + 1i) {`);
    this.depth++; this.scopes.push(new Map([[k, { w, min: lo, max: hi }]]));
    if (t.isBlock(s.statement)) for (const st of s.statement.statements) this.stmt(st); else this.stmt(s.statement);
    this.scopes.pop(); this.depth--;
    this.emit("}");
  }
}

class Widen extends Error {}

function COMPOUND(t: typeof ts): Record<number, ts.SyntaxKind> {
  const K = t.SyntaxKind;
  return {
    [K.PlusEqualsToken]: K.PlusToken, [K.MinusEqualsToken]: K.MinusToken, [K.AsteriskEqualsToken]: K.AsteriskToken, [K.SlashEqualsToken]: K.SlashToken,
    [K.PercentEqualsToken]: K.PercentToken, [K.AmpersandEqualsToken]: K.AmpersandToken, [K.BarEqualsToken]: K.BarToken, [K.CaretEqualsToken]: K.CaretToken,
    [K.LessThanLessThanEqualsToken]: K.LessThanLessThanToken, [K.GreaterThanGreaterThanEqualsToken]: K.GreaterThanGreaterThanToken,
    [K.GreaterThanGreaterThanGreaterThanEqualsToken]: K.GreaterThanGreaterThanGreaterThanToken,
  };
}

function assignsName(t: typeof ts, node: ts.Node, name: string): boolean {
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (t.isBinaryExpression(n) && n.operatorToken.kind >= t.SyntaxKind.FirstAssignment && n.operatorToken.kind <= t.SyntaxKind.LastAssignment && t.isIdentifier(n.left) && n.left.text === name) found = true;
    if ((t.isPostfixUnaryExpression(n) || t.isPrefixUnaryExpression(n)) && (n.operator === t.SyntaxKind.PlusPlusToken || n.operator === t.SyntaxKind.MinusMinusToken) && t.isIdentifier(n.operand) && n.operand.text === name) found = true;
    t.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

function constNumber(t: typeof ts, e: ts.Expression): number | null {
  while (t.isParenthesizedExpression(e)) e = e.expression;
  if (t.isNumericLiteral(e)) return Number(e.text);
  if (t.isPrefixUnaryExpression(e) && e.operator === t.SyntaxKind.MinusToken) { const v = constNumber(t, e.operand); return v === null ? null : -v; }
  return null;
}

/** Names of bindings the body writes (element stores and record setters), found before translation. */
function writtenBindings(t: typeof ts, fn: ts.ArrowFunction | ts.FunctionExpression, ioName: string | null, destructured: Map<string, string>, views: Map<string, ViewClass>): Set<string> {
  const out = new Set<string>();
  const bindingName = (e: ts.Expression): string | null => {
    while (t.isParenthesizedExpression(e)) e = e.expression;
    if (t.isPropertyAccessExpression(e) && t.isIdentifier(e.expression) && e.expression.text === ioName) return e.name.text;
    if (t.isIdentifier(e) && destructured.has(e.text)) return destructured.get(e.text)!;
    return null;
  };
  const visit = (n: ts.Node): void => {
    if (t.isBinaryExpression(n) && n.operatorToken.kind >= t.SyntaxKind.FirstAssignment && n.operatorToken.kind <= t.SyntaxKind.LastAssignment && t.isElementAccessExpression(n.left)) {
      const b = bindingName(n.left.expression); if (b) out.add(b);
    }
    if ((t.isPostfixUnaryExpression(n) || t.isPrefixUnaryExpression(n)) && t.isElementAccessExpression(n.operand)) { const b = bindingName(n.operand.expression); if (b) out.add(b); }
    if (t.isCallExpression(n) && t.isPropertyAccessExpression(n.expression)) {
      const b = bindingName(n.expression.expression);
      if (b && views.get(b)?.setters.has(n.expression.name.text)) out.add(b);
    }
    t.forEachChild(n, visit);
  };
  visit(fn.body);
  return out;
}

/* ── the bindings' types ── */

const ARRAY_TYPES: Readonly<Record<string, WScalar>> = { Float32Array: "f32", Int32Array: "i32", Uint32Array: "u32" };
const REFUSED_ARRAYS = new Set(["Float64Array", "Uint8Array", "Int8Array", "Uint8ClampedArray", "Uint16Array", "Int16Array", "Float16Array", "BigInt64Array", "BigUint64Array", "DataView", "ArrayBuffer"]);

function bindingMembers(p: Program, file: string, node: ts.TypeNode): { name: string; type: ts.TypeNode; file: string }[] {
  const t = p.t;
  if (t.isTypeLiteralNode(node)) {
    return node.members.map((m) => {
      if (!t.isPropertySignature(m) || !m.type || !m.name || !(t.isIdentifier(m.name) || t.isStringLiteral(m.name))) return refuse(m, "a binding that is not a named, typed property");
      if (m.questionToken) refuse(m, "an optional binding");
      return { name: m.name.text, type: m.type, file };
    });
  }
  if (t.isTypeReferenceNode(node) && t.isIdentifier(node.typeName)) {
    const decl = findDeclaration(p, file, node.typeName.text);
    if (decl && t.isTypeAliasDeclaration(decl.node)) return bindingMembers(p, decl.file, decl.node.type);
    if (decl && t.isInterfaceDeclaration(decl.node)) {
      if (decl.node.heritageClauses?.length) refuse(decl.node, "a bindings interface that extends another");
      return bindingMembers(p, decl.file, t.factory.createTypeLiteralNode(decl.node.members) as ts.TypeLiteralNode).map((m) => ({ ...m, file: decl.file }));
    }
  }
  return refuse(node, "the bindings parameter's type must be an object type literal, interface or type alias");
}

function classifyBinding(p: Program, file: string, name: string, type: ts.TypeNode, scalars: ReadonlyMap<string, WScalar>): BindingInfo {
  const t = p.t;
  const w = name;
  if (type.kind === t.SyntaxKind.NumberKeyword) { const ty = scalars.get(name) ?? "f32"; return { binding: { name, kind: "scalar", type: ty, access: "none", reads: [] }, w, written: false, scalarType: ty }; }
  if (t.isTypeReferenceNode(type) && t.isIdentifier(type.typeName)) {
    const n = type.typeName.text;
    if (n === "Int32" || n === "Uint32") { const ty: WScalar = n === "Int32" ? "i32" : "u32"; return { binding: { name, kind: "scalar", type: ty, access: "none", reads: [] }, w, written: false, scalarType: ty }; }
    if (ARRAY_TYPES[n]) return { binding: { name, kind: "array", type: ARRAY_TYPES[n], storage: n, access: "none", reads: [] }, w, written: false };
    if (REFUSED_ARRAYS.has(n)) return refuse(type, `'${name}' is a ${n}; WGSL has no f64, 8-, 16- or 64-bit storage (use a 32-bit typed array)`);
    const decl = findDeclaration(p, file, n);
    if (decl && t.isClassDeclaration(decl.node)) {
      const view = viewClass(p, decl.node);
      if (typeof view === "string") return refuse(type, view);
      return { binding: { name, kind: "record", access: "none", reads: [], layout: view.layout }, w, written: false, view };
    }
  }
  return refuse(type, `the binding '${name}' has a type the GPU lane does not take (32-bit typed arrays, layout views, number, Int32, Uint32)`);
}

/* ── options ── */

interface Options { name: string; precision: Precision; tolerance: { ulps: number; abs: number }; workgroupSize: number; scalars: Map<string, WScalar> }
function readOptions(t: typeof ts, node: ts.Expression): Options {
  if (!t.isObjectLiteralExpression(node)) return refuse(node, "the kernel's options must be an object literal");
  let name: string | null = null, precision: Precision = "exact", ulps = 0, abs = 0, workgroupSize = 64;
  const scalars = new Map<string, WScalar>();
  for (const prop of node.properties) {
    if (!t.isPropertyAssignment(prop) || !t.isIdentifier(prop.name)) return refuse(prop, "a kernel option that is not a plain property");
    const key = prop.name.text, v = prop.initializer;
    if (key === "name") { if (!t.isStringLiteralLike(v)) refuse(v, "the kernel's name must be a string literal"); name = (v as ts.StringLiteral).text; }
    else if (key === "precision") { if (!t.isStringLiteralLike(v) || (v.text !== "exact" && v.text !== "relaxed")) refuse(v, 'precision must be "exact" or "relaxed"'); precision = (v as ts.StringLiteral).text as Precision; }
    else if (key === "workgroupSize") { const n = constNumber(t, v); if (n === null || !Number.isInteger(n) || n < 1 || n > 256) refuse(v, "workgroupSize must be an integer literal in [1, 256]"); workgroupSize = n!; }
    else if (key === "tolerance") {
      if (!t.isObjectLiteralExpression(v)) return refuse(v, "tolerance must be an object literal");
      for (const q of v.properties) {
        if (!t.isPropertyAssignment(q) || !t.isIdentifier(q.name)) return refuse(q, "a tolerance field that is not a plain property");
        const n = constNumber(t, q.initializer);
        if (n === null || n < 0) refuse(q.initializer, "a tolerance must be a non-negative number literal");
        if (q.name.text === "ulps") ulps = n!; else if (q.name.text === "abs") abs = n!; else refuse(q, `unknown tolerance field '${q.name.text}'`);
      }
    } else if (key === "scalars") {
      if (!t.isObjectLiteralExpression(v)) return refuse(v, "scalars must be an object literal");
      for (const q of v.properties) {
        if (!t.isPropertyAssignment(q) || !(t.isIdentifier(q.name) || t.isStringLiteral(q.name)) || !t.isStringLiteralLike(q.initializer) || !["i32", "u32", "f32"].includes(q.initializer.text))
          return refuse(q, 'each scalar is "i32", "u32" or "f32"');
        scalars.set(q.name.text, q.initializer.text as WScalar);
      }
    } else refuse(prop, `unknown kernel option '${key}'`);
  }
  if (name === null) return refuse(node, "the kernel has no name");
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || WGSL_RESERVED.has(name) || name.includes("__")) refuse(node, `the kernel name '${name}' is not a plain identifier`);
  return { name, precision, tolerance: { ulps, abs }, workgroupSize, scalars };
}

/* ── the program ── */

/** Every kernel of the program, accepted (with its WGSL body) or refused (with the reason). */
export function analyzeKernels(sourceTexts: ReadonlyMap<string, string>, options: { strictMath?: boolean } = {}): KernelAnalysis {
  const p = parseProgram(sourceTexts);
  const out: KernelAnalysis = { accepted: [], refused: [] };
  if (p.kernelFiles.size === 0) return out;
  const t = p.t;
  const names = new Set<string>();
  for (const [file, sf] of p.files) {
    if (p.kernelFiles.has(file)) continue;
    const { names: kernelNames, namespaces } = kernelBindings(p, file);
    if (kernelNames.size === 0 && namespaces.size === 0) continue;
    const visit = (n: ts.Node): void => {
      if (t.isCallExpression(n)) {
        const c = n.expression;
        const isKernel = (t.isIdentifier(c) && kernelNames.has(c.text)) || (t.isPropertyAccessExpression(c) && t.isIdentifier(c.expression) && namespaces.has(c.expression.text) && c.name.text === "kernel");
        if (isKernel) analyzeOne(p, file, sf, n, out, names, options);
      }
      t.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

function position(sf: ts.SourceFile, node: ts.Node): { line: number; column: number } {
  const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  return { line: lc.line + 1, column: lc.character + 1 };
}

function analyzeOne(p: Program, file: string, sf: ts.SourceFile, call: ts.CallExpression, out: KernelAnalysis, names: Set<string>, options: { strictMath?: boolean }): void {
  const t = p.t;
  let kernelName = "(unnamed)";
  try {
    const [opts, body] = call.arguments;
    if (!opts || !body) refuse(call, "kernel() takes the options and the body");
    const o = readOptions(t, opts!);
    kernelName = o.name;
    if (names.has(o.name)) refuse(opts!, `a second kernel named '${o.name}'`);
    names.add(o.name);
    if (o.precision === "relaxed" && options.strictMath) refuse(opts!, "math=strict refuses relaxed kernels for the GPU lane");
    // The body: a function literal, or the name of a module-level function (a `function` declaration, or a `const`
    // holding a function literal), here or imported, so a body written before it became a kernel needs no rewrite.
    let fn: ts.ArrowFunction | ts.FunctionExpression;
    let bodyFile = file;
    if (t.isArrowFunction(body!) || t.isFunctionExpression(body!)) fn = body!;
    else if (t.isIdentifier(body!)) {
      const decl = findDeclaration(p, file, body!.text);
      const init = decl && t.isVariableDeclaration(decl.node) && (decl.node.parent.flags & t.NodeFlags.Const) ? decl.node.initializer : undefined;
      if (decl && t.isFunctionDeclaration(decl.node) && decl.node.body) fn = decl.node as unknown as ts.FunctionExpression;
      else if (init && (t.isArrowFunction(init) || t.isFunctionExpression(init))) fn = init;
      else return void refuse(body!, `'${body!.text}' is not a module-level function (a function declaration or a const function literal)`);
      bodyFile = decl!.file;
    } else return void refuse(body!, "the body must be a function literal or the name of a module-level function");
    if (fn.modifiers?.some((m) => m.kind === t.SyntaxKind.AsyncKeyword) || (t.isFunctionExpression(fn) && fn.asteriskToken)) refuse(fn, "an async or generator body");
    if (fn.parameters.length < 1 || fn.parameters.length > 2) refuse(fn, "the body takes (i, io)");
    const bindings = new Map<string, BindingInfo>();
    const ioParam = fn.parameters[1];
    let ioName: string | null = null;
    const destructured = new Map<string, string>();
    if (ioParam) {
      if (!ioParam.type) refuse(ioParam, "the bindings parameter needs a type annotation (the GPU lane binds by it)");
      for (const m of bindingMembers(p, bodyFile, ioParam.type!)) bindings.set(m.name, { ...classifyBinding(p, m.file, m.name, m.type, o.scalars), w: `${o.name}_${wgslIdent(m.name)}` });
      if (t.isIdentifier(ioParam.name)) ioName = ioParam.name.text;
      else if (t.isObjectBindingPattern(ioParam.name)) for (const el of ioParam.name.elements) if (t.isIdentifier(el.name)) destructured.set(el.name.text, el.propertyName && t.isIdentifier(el.propertyName) ? el.propertyName.text : el.name.text);
    }
    // `const p = io.ps` at the top of the body names a binding (never reassigned: it is const).
    const aliases = new Map<string, string>();
    if (t.isBlock(fn.body) && ioName !== null) for (const st of fn.body.statements) {
      if (!t.isVariableStatement(st) || !(st.declarationList.flags & t.NodeFlags.Const)) continue;
      for (const d of st.declarationList.declarations) {
        let init = d.initializer;
        while (init && t.isParenthesizedExpression(init)) init = init.expression;
        if (t.isIdentifier(d.name) && init && t.isPropertyAccessExpression(init) && t.isIdentifier(init.expression) && init.expression.text === ioName && bindings.get(init.name.text)?.binding.kind !== "scalar" && bindings.has(init.name.text))
          aliases.set(d.name.text, init.name.text);
      }
    }
    for (const [a, b] of aliases) destructured.set(a, b);
    for (const sname of o.scalars.keys()) if (bindings.get(sname)?.binding.kind !== "scalar") refuse(opts!, `scalars names '${sname}', which is not a number binding`);
    const views = new Map([...bindings].filter(([, b]) => b.view).map(([k, b]) => [k, b.view!]));
    for (const w of writtenBindings(t, fn, ioName, destructured, views)) { const b = bindings.get(w); if (b) b.written = true; }
    for (const b of bindings.values()) if (b.written && b.binding.kind === "scalar") refuse(fn, `the body assigns the scalar binding '${b.binding.name}'`);
    // Translate; a relaxed kernel's integer local that receives a float is widened to f32 and the body translated again.
    let widen = new Set<string>();
    let lines: string[] | null = null;
    for (let attempt = 0; attempt < 16 && lines === null; attempt++) {
      for (const b of bindings.values()) { b.binding.reads = []; b.binding.access = b.written ? "read_write" : "none"; }
      const tr = new KernelTranslator(p, bodyFile, o.name, o.precision, bindings, widen, aliases);
      try { lines = tr.translate(fn); } catch (e) { if (!(e instanceof Widen)) throw e; widen = tr.widen; }
    }
    if (lines === null) return void refuse(fn, "the body's local types did not settle");
    out.accepted.push({
      name: o.name, precision: o.precision, tolerance: o.tolerance, workgroupSize: o.workgroupSize,
      bindings: [...bindings.values()].map((b) => b.binding), body: lines,
      names: { uniform: `${o.name}_p`, params: `${o.name}_Params`, bindings: Object.fromEntries([...bindings].map(([k, b]) => [k, b.w])) },
      source: { file, line: position(sf, call).line },
    });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    const at = position(e.node.getSourceFile() ?? sf, e.node);
    out.refused.push({ kernel: kernelName, code: KERNEL_REFUSAL_CODE, message: e.message, file: e.node.getSourceFile()?.fileName ?? file, ...at });
  }
}
