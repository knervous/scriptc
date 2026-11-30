/* The WGSL of one auto kernel, generated from an accepted loop's IR (discover.ts's plan, over the inlined loop), and its
 * manifest record: shared by the replacement lane (auto-lower.ts, a loop whose output goes straight into a GPU upload)
 * and the shadow lane (a loop whose output the CPU reads: the GPU runs it beside the CPU and the two are compared).
 *
 * Values:
 * - JavaScript numbers are f32, or f32 pairs (hi = fround(x), lo = fround(x − hi)) for Float64Array elements and the
 *   numbers the kernel reads from outside the loop. A pair's sum or difference is (hi ± hi) + (lo ± lo).
 * - int32 values (JavaScript's bitwise results, integer elements, indices) are i32, and `>>>` results u32, with
 *   JavaScript's semantics: shifts mask their count, Math.imul wraps.
 * Arrays:
 * - Every 32-bit array binds as `array<u32>` (copies are bit for bit); a Float64Array input as hi and lo arrays of
 *   f32; a narrow integer array (read only) as its words, elements extracted; a DataView as its words.
 * The body runs inside a one-pass loop, so `continue` ends the iteration. Reductions accumulate per invocation, then a
 * workgroup tree writes one partial per workgroup, which the host folds with the loop's initial value:
 * - an integer sum in a 64-bit accumulator (vec2<u32>), exact as JavaScript's f64 sum is to 2^53;
 * - an int32 sum, a bitwise fold, a min or max (JavaScript's comparison: a NaN is never taken) in their own type;
 * - a relaxed sum in f32, with Σ|x| beside it for its tolerance. */
import type { IrExpr, IrStmt } from "../../ir/ir.js";
import { unwrap, type Fold, type LoopPlan } from "./discover.js";

export interface AutoKernelArray {
  /** The binding key (a local's id, or `field:<text>`) and display name. */
  key: string;
  name: string;
  /** Position among the call's array arguments. */
  arg: number;
  ctor: string;
  elem: string;
  binding: number;
  bindingLo?: number;
  access: "read" | "read_write";
  /** Accessed as 32-bit words through a DataView (`elem` u8). */
  word?: boolean;
  /** Element index ranges (words for a DataView), `scale * i + [min, max]`; `symbolic` ranges are checked by the host
   * from the bound only where it can (the host checks every array's length against what it can compute). */
  reads: { scale: number; min: number; max: number; symbolic?: boolean }[];
  writes: { scale: number; min: number; max: number }[];
}
export interface AutoKernelScalar {
  name: string;
  /** Used as an integer (an index, a bound): the host checks it is an int32. */
  int: boolean;
  /** An array's length, computed by the host from that array argument (not passed). */
  lengthOf?: number;
}
export interface AutoKernelFold {
  name: string;
  op: Fold;
  precision: "exact" | "relaxed";
  /** The partials' binding and element type; a relaxed sum's Σ|x| partials. */
  binding: number;
  type: "u64" | "i32" | "f32";
  absBinding?: number;
}
export interface AutoKernel {
  site: number;
  /** "upload": replaces its loop and upload; "shadow": runs beside its loop, compared with it. */
  mode: "upload" | "shadow";
  name: string;
  entry: string;
  function: string;
  source: { file: string; line: number };
  precision: "exact" | "relaxed";
  tolerance: { ulps: number; abs: number };
  workgroupSize: number;
  start: number;
  step: number;
  inclusive: boolean;
  params: { binding: number; size: number };
  arrays: AutoKernelArray[];
  scalars: AutoKernelScalar[];
  folds: AutoKernelFold[];
  output: { array: string; elementsPerIteration: number } | null;
  /** An inner loop accumulating floats into a local (each output a sum of its trips' terms): its trip count, a literal
   * or a number the call passes; the host bounds the outputs' error by it. */
  accumulates?: { trips: number | { scalar: number } };
  guards: string[];
  version: { object: string; key: string; inputs: string[] } | null;
}

export class NotLowered extends Error {}
export const notLowered = (why: string): never => { throw new NotLowered(why); };

const nameOf = (id: string): string => id.replace(/\.\d+$/, "");
const wgslName = (prefix: string, id: string): string => `${prefix}_${id.replace(/[^A-Za-z0-9_]/g, "_")}`;
const CTOR: Record<string, string> = { f32: "Float32Array", f64: "Float64Array", i32: "Int32Array", u32: "Uint32Array", u8: "Uint8Array", i8: "Int8Array",
  u16: "Uint16Array", i16: "Int16Array", u8c: "Uint8ClampedArray" };
const NARROW: Record<string, { bits: number; signed: boolean }> = { u8: { bits: 8, signed: false }, u8c: { bits: 8, signed: false }, i8: { bits: 8, signed: true },
  u16: { bits: 16, signed: false }, i16: { bits: 16, signed: true } };
const opOf = (a: IrExpr | undefined): string => (a?.kind === "strLit" ? (a as IrExpr & { value: string }).value : "");

/** The WGSL helpers every module with a 64-bit sum needs (emitted once). */
export const WGSL_HELPERS = `fn auto_add64(a: vec2<u32>, b: vec2<u32>) -> vec2<u32> {
  let lo = a.x + b.x;
  return vec2<u32>(lo, a.y + b.y + select(0u, 1u, lo < a.x));
}
fn auto_i64(v: i32) -> vec2<u32> { return vec2<u32>(bitcast<u32>(v), select(0u, 0xffffffffu, v < 0i)); }
`;

type Ty = "f32" | "i32" | "u32" | "bool" | "pair";
interface V { code: string; ty: Ty }
interface Bound extends AutoKernelArray { w: string; wLo?: string }

class Emitter {
  readonly lines: string[] = [];
  private readonly locals = new Map<string, { name: string; ty: Ty }>();
  private readonly inner = new Map<string, string>();
  private depth = 2;
  /** Per fold: its accumulator's WGSL name and value type, set by its first update. */
  readonly accs = new Map<string, { name: string; op: Fold; ty: "f32" | "i32" | "u64" }>();
  readonly intScalars = new Set<string>();
  /** Locals the body assigns after declaring them: one declared with a literal holds whatever it is given (f32). */
  private readonly assigned = new Set<string>();
  constructor(private readonly plan: LoopPlan, private readonly arrays: Map<string, Bound>, private readonly scalars: Map<string, string>,
    private readonly uniform: string, body: IrStmt[] = []) {
    const scan = (n: unknown): void => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach(scan); return; }
      const o = n as { kind?: string; localId?: string };
      if (o.kind === "assign" && o.localId) this.assigned.add(o.localId);
      for (const v of Object.values(n)) if (v && typeof v === "object") scan(v);
    };
    scan(body);
    for (const f of plan.folds) this.accs.set(f.id, { name: wgslName("r", f.id), op: f.op, ty: f.op === "sum" && f.precision === "relaxed" ? "f32" : f.op === "sum" ? "u64" : "i32" });
  }

  private pad(): string { return "  ".repeat(this.depth); }
  private push(line: string): void { this.lines.push(`${this.pad()}${line}`); }
  f32(v: V): string {
    if (v.ty === "f32") return v.code;
    if (v.ty === "pair") return `(${v.code}.x + ${v.code}.y)`;
    if (v.ty === "bool") return notLowered("a boolean used as a number");
    return `f32(${v.code})`;
  }
  private i32(v: V): string {
    if (v.ty === "i32") return v.code;
    if (v.ty === "u32") return `bitcast<i32>(${v.code})`;
    return notLowered("a fractional value where JavaScript takes an int32 (ToInt32 wraps, the GPU's conversion saturates)");
  }
  private lit(x: number): string {
    // (Infinities and NaN cannot be WGSL constants: built from the kernel's runtime zero.)
    if (Number.isNaN(x)) return "bitcast<f32>(0x7fc00000u + rt0)";
    if (x === Infinity) return "bitcast<f32>(0x7f800000u + rt0)";
    if (x === -Infinity) return "bitcast<f32>(0xff800000u + rt0)";
    const t = String(x);
    return /[.e]/.test(t) ? `${t}f` : `${t}.0f`;
  }

  /** The binding of an array expression (a local or a field read). */
  private binding(arr: IrExpr): Bound {
    const a = unwrap(arr);
    const key = a.kind === "varRef" ? a.localId : a.kind === "fieldGet" || a.kind === "recordGet" ? `field:${fieldText(a)}` : null;
    const b = key ? this.arrays.get(key) : undefined;
    return b ?? notLowered("an array the kernel does not bind");
  }

  /** An integer expression (an index, a bound) as i32. */
  index(e: IrExpr): string {
    const v = unwrap(e);
    switch (v.kind) {
      case "numLit": if (!Number.isInteger(v.value) || Math.abs(v.value) >= 2 ** 31) notLowered("an index that is not an int32 literal"); return `${v.value}i`;
      case "varRef": {
        if (v.localId === this.plan.induction) return "i";
        const inner = this.inner.get(v.localId);
        if (inner) return inner;
        const l = this.locals.get(v.localId);
        if (l && (l.ty === "i32" || l.ty === "u32")) return l.ty === "i32" ? l.name : `bitcast<i32>(${l.name})`;
        const s = this.scalars.get(v.localId);
        if (s) { this.intScalars.add(v.localId); return `${this.uniform}.${s}_i`; }
        return notLowered(`the index '${nameOf(v.localId)}' is not an integer of the loop`);
      }
      case "bin": {
        const op = v.op as string;
        if (op === "+" || op === "-" || op === "*") return `(${this.index(v.left)} ${op} ${this.index(v.right)})`;
        if ((op === "|" || op === ">>>") && unwrap(v.right).kind === "numLit" && (unwrap(v.right) as IrExpr & { value: number }).value === 0) return this.index(v.left);
        return this.i32(this.value(v));
      }
      case "libCall": {
        if (v.fn === "dyn.arithmetic" && ["+", "-", "*"].includes(opOf(v.args[2]))) return `(${this.index(v.args[0]!)} ${opOf(v.args[2])} ${this.index(v.args[1]!)})`;
        if (v.fn === "dyn.add") return `(${this.index(v.args[0]!)} + ${this.index(v.args[1]!)})`;
        return this.i32(this.value(v));
      }
      case "fieldGet": case "recordGet": {
        const s = this.scalars.get(`field:${fieldText(v)}`);
        if (s) { this.intScalars.add(`field:${fieldText(v)}`); return `${this.uniform}.${s}_i`; }
        return notLowered("a field index the kernel does not bind");
      }
      case "bytesIntrinsic": if (v.method === "length") { const k = `len:${keyOf(v.receiver!)}`, s = this.scalars.get(k); if (s) { this.intScalars.add(k); return `${this.uniform}.${s}_i`; } }
        return this.i32(this.value(v));
      default: return this.i32(this.value(v));
    }
  }

  private read(arr: IrExpr, index: IrExpr): V {
    const a = this.binding(arr);
    const at = `u32(${this.index(index)})`;
    if (a.elem === "f64") return { code: `vec2<f32>(${a.w}[${at}], ${a.wLo}[${at}])`, ty: "pair" };
    if (a.elem === "f32") return { code: `bitcast<f32>(${a.w}[${at}])`, ty: "f32" };
    if (a.elem === "i32") return { code: `bitcast<i32>(${a.w}[${at}])`, ty: "i32" };
    if (a.elem === "u32") return { code: `${a.w}[${at}]`, ty: "u32" };
    const n = NARROW[a.elem];
    if (n && !a.word) {
      // An element of a narrow array from its little-endian word.
      const per = 32 / n.bits, k = `(${at})`;
      const word = `${a.w}[${k} / ${per}u]`, shift = `((${k} % ${per}u) * ${n.bits}u)`;
      return n.signed ? { code: `((bitcast<i32>(${word}) << (${32 - n.bits}u - ${shift})) >> ${32 - n.bits}u)`, ty: "i32" }
        : { code: `i32((${word} >> ${shift}) & ${(2 ** n.bits) - 1}u)`, ty: "i32" };
    }
    return notLowered(`a read of ${a.elem} elements`);
  }

  /** A raw 32-bit word read, for a copy between arrays of one kind (bit for bit, NaN payloads included). */
  private rawRead(e: IrExpr, elem: string): string | null {
    const v = unwrap(e);
    let arr: IrExpr | undefined, index: IrExpr | undefined;
    if (v.kind === "call" && v.callee === "%dyn.class.index.get") [arr, index] = (v as IrExpr & { args: IrExpr[] }).args;
    else if (v.kind === "bytesIntrinsic" && v.method === "get") { arr = v.receiver; index = v.args[0]; }
    if (!arr || !index) return null;
    let a: Bound;
    try { a = this.binding(arr); } catch { return null; }
    if (a.elem !== elem || elem === "f64" || NARROW[elem] || a.word) return null;
    return `${a.w}[u32(${this.index(index)})]`;
  }

  /** A DataView word at a byte offset (a multiple of 4, proven). */
  private word(view: IrExpr, offset: IrExpr): { w: string; at: string } {
    const a = this.binding(view);
    if (!a.word) notLowered("a DataView the kernel binds by element");
    return { w: a.w, at: `(u32(${this.index(offset)}) / 4u)` };
  }

  value(e: IrExpr): V {
    switch (e.kind) {
      // An integer in [2^31, 2^32) (a mask such as 0xedb88320) is a u32 constant: its ToInt32 is its bit pattern.
      case "numLit": return Number.isInteger(e.value) && Math.abs(e.value) < 2 ** 31 ? { code: `${e.value}i`, ty: "i32" }
        : Number.isInteger(e.value) && e.value >= 2 ** 31 && e.value < 2 ** 32 ? { code: `${e.value}u`, ty: "u32" } : { code: this.lit(e.value), ty: "f32" };
      case "boolLit": return { code: e.value ? "true" : "false", ty: "bool" };
      case "dynFrom": case "dynCheck": return this.value((e as IrExpr & { value: IrExpr }).value);
      case "toBool": {
        const x = this.value((e as IrExpr & { operand: IrExpr }).operand);
        return x.ty === "bool" ? x : x.ty === "f32" || x.ty === "pair" ? { code: `(${this.f32(x)} != 0.0f)`, ty: "bool" } : { code: `(${x.code} != ${x.ty === "u32" ? "0u" : "0i"})`, ty: "bool" };
      }
      case "varRef": {
        if (e.localId === this.plan.induction) return { code: "i", ty: "i32" };
        const inner = this.inner.get(e.localId);
        if (inner) return { code: inner, ty: "i32" };
        const l = this.locals.get(e.localId);
        if (l) return { code: l.name, ty: l.ty };
        const s = this.scalars.get(e.localId);
        if (s) return { code: `vec2<f32>(${this.uniform}.${s}_hi, ${this.uniform}.${s}_lo)`, ty: "pair" };
        return notLowered(`'${nameOf(e.localId)}' is not bound to the kernel`);
      }
      case "fieldGet": case "recordGet": {
        const s = this.scalars.get(`field:${fieldText(e)}`);
        if (s) return { code: `vec2<f32>(${this.uniform}.${s}_hi, ${this.uniform}.${s}_lo)`, ty: "pair" };
        return notLowered(`the field '${fieldText(e)}' is not bound to the kernel`);
      }
      case "seqExpr": {
        // An inlined helper: its local work first, then its value.
        for (const st of (e as IrExpr & { stmts: IrStmt[] }).stmts) this.stmt(st);
        return this.value((e as IrExpr & { result: IrExpr }).result);
      }
      case "bin": return this.binary(e.op as string, e.left, e.right);
      case "unary": {
        const x = this.value((e as IrExpr & { operand: IrExpr }).operand);
        if (e.op === "-") return x.ty === "bool" ? notLowered("negation of a boolean") : x.ty === "u32" ? { code: `(-f32(${x.code}))`, ty: "f32" } : { code: `(-${x.code})`, ty: x.ty };
        if (e.op === "!") return x.ty === "bool" ? { code: `(!${x.code})`, ty: "bool" } : notLowered("! of a number");
        if (e.op === "~") return { code: `(~${this.i32(x)})`, ty: "i32" };
        return notLowered(`the unary ${e.op}`);
      }
      case "ternary": {
        const c = this.value(e.cond), t = this.value(e.then), f = this.value(e.else_);
        if (c.ty !== "bool") return notLowered("a condition that is not a comparison");
        if (t.ty === f.ty && t.ty !== "pair") return { code: `select(${f.code}, ${t.code}, ${c.code})`, ty: t.ty };
        // An int32 and a uint32 branch: the same 32 bits either way where the result is taken back to int32 (as the
        // analysis's precision says; a shadow run checks it).
        if ((t.ty === "i32" || t.ty === "u32") && (f.ty === "i32" || f.ty === "u32")) return { code: `select(${this.i32(f)}, ${this.i32(t)}, ${c.code})`, ty: "i32" };
        return { code: `select(${this.f32(f)}, ${this.f32(t)}, ${c.code})`, ty: "f32" };
      }
      case "logical": {
        const l = this.value((e as IrExpr & { left: IrExpr }).left), r = this.value((e as IrExpr & { right: IrExpr }).right);
        if (l.ty !== "bool" || r.ty !== "bool") return notLowered("&& or || of numbers");
        return { code: `(${l.code} ${e.op} ${r.code})`, ty: "bool" };
      }
      case "bytesIntrinsic": {
        if (e.method === "get") return this.read(e.receiver!, e.args[0]!);
        if (e.method === "length") return { code: `${this.uniform}.${this.scalars.get(`len:${keyOf(e.receiver!)}`) ?? notLowered("a length the kernel does not bind")}_i`, ty: "i32" };
        if (e.method === "dvGetFloat32" || e.method === "dvGetUint32" || e.method === "dvGetInt32") {
          const { w, at } = this.word(e.receiver!, e.args[0]!);
          return e.method === "dvGetFloat32" ? { code: `bitcast<f32>(${w}[${at}])`, ty: "f32" } : e.method === "dvGetUint32" ? { code: `${w}[${at}]`, ty: "u32" } : { code: `bitcast<i32>(${w}[${at}])`, ty: "i32" };
        }
        return notLowered(`the typed-array member ${e.method}`);
      }
      case "call": {
        const args = (e as IrExpr & { args: IrExpr[] }).args;
        if (e.callee === "%dyn.class.index.get") return this.read(args[0]!, args[1]!);
        return notLowered(`a call of ${e.callee}`);
      }
      case "libCall": {
        if (e.fn === "dyn.arithmetic" || e.fn === "dyn.compare" || e.fn === "dyn.bitwise") return this.binary(opOf(e.args[2]), e.args[0]!, e.args[1]!);
        if (e.fn === "dyn.add") return this.binary("+", e.args[0]!, e.args[1]!);
        if (String(e.fn).startsWith("math.")) return this.math(String(e.fn).slice(5), e.args);
        return notLowered(`the builtin ${e.fn}`);
      }
      default: return notLowered(`a value of kind ${e.kind}`);
    }
  }

  private math(fn: string, args: IrExpr[]): V {
    const one: Record<string, string> = { sqrt: "sqrt", floor: "floor", ceil: "ceil", trunc: "trunc", sin: "sin", cos: "cos", tan: "tan", exp: "exp", log: "log", sign: "sign" };
    if (fn === "fround" && args.length === 1) return { code: this.f32(this.value(args[0]!)), ty: "f32" };
    if (fn === "imul" && args.length === 2) return { code: `(${this.i32(this.value(args[0]!))} * ${this.i32(this.value(args[1]!))})`, ty: "i32" };
    if (fn === "clz32" && args.length === 1) return { code: `i32(countLeadingZeros(bitcast<u32>(${this.i32(this.value(args[0]!))})))`, ty: "i32" };
    if (fn === "abs" && args.length === 1) { const x = this.value(args[0]!); return x.ty === "i32" ? { code: `abs(${x.code})`, ty: "i32" } : { code: `abs(${this.f32(x)})`, ty: "f32" }; }
    if (one[fn] && args.length === 1) return { code: `${one[fn]}(${this.f32(this.value(args[0]!))})`, ty: "f32" };
    if ((fn === "min" || fn === "max" || fn === "atan2" || fn === "pow") && args.length === 2) {
      const a = this.value(args[0]!), b = this.value(args[1]!);
      if ((fn === "min" || fn === "max") && a.ty === "i32" && b.ty === "i32") return { code: `${fn}(${a.code}, ${b.code})`, ty: "i32" };
      return { code: `${fn}(${this.f32(a)}, ${this.f32(b)})`, ty: "f32" };
    }
    return notLowered(`Math.${fn}`);
  }

  private binary(op: string, left: IrExpr, right: IrExpr): V {
    const l = this.value(left), r = this.value(right);
    const int = (x: V) => x.ty === "i32" || x.ty === "u32";
    if (["<", "<=", ">", ">=", "===", "!==", "==", "!="].includes(op)) {
      const cop = op === "===" || op === "==" ? "==" : op === "!==" || op === "!=" ? "!=" : op;
      if (l.ty === r.ty && (l.ty === "i32" || l.ty === "u32")) return { code: `(${l.code} ${cop} ${r.code})`, ty: "bool" };
      return { code: `(${this.f32(l)} ${cop} ${this.f32(r)})`, ty: "bool" };
    }
    if (op === "|" || op === "&" || op === "^") return { code: `(${this.i32(l)} ${op} ${this.i32(r)})`, ty: "i32" };
    if (op === "<<") return { code: `(${this.i32(l)} << (bitcast<u32>(${this.i32(r)}) & 31u))`, ty: "i32" };
    if (op === ">>") return { code: `(${this.i32(l)} >> (bitcast<u32>(${this.i32(r)}) & 31u))`, ty: "i32" };
    if (op === ">>>") return { code: `(bitcast<u32>(${this.i32(l)}) >> (bitcast<u32>(${this.i32(r)}) & 31u))`, ty: "u32" };
    if (op === "+" || op === "-") {
      if (l.ty === "pair" && r.ty === "pair") return { code: `((${l.code}.x ${op} ${r.code}.x) + (${l.code}.y ${op} ${r.code}.y))`, ty: "f32" };
      if (l.ty === "pair") return { code: `((${l.code}.x ${op} ${this.f32(r)}) + ${l.code}.y)`, ty: "f32" };
      if (r.ty === "pair") return { code: `((${this.f32(l)} ${op} ${r.code}.x) ${op} ${r.code}.y)`, ty: "f32" };
      // Integer arithmetic wraps on the GPU: exact where JavaScript's result is taken back to int32 (the analysis's
      // precision says so; a shadow run checks it).
      if (int(l) && int(r)) return { code: `(${this.i32(l)} ${op} ${this.i32(r)})`, ty: "i32" };
      return { code: `(${this.f32(l)} ${op} ${this.f32(r)})`, ty: "f32" };
    }
    if (op === "*") return int(l) && int(r) ? { code: `(${this.i32(l)} * ${this.i32(r)})`, ty: "i32" } : { code: `(${this.f32(l)} * ${this.f32(r)})`, ty: "f32" };
    if (op === "%") return int(l) && int(r) ? { code: `(${this.i32(l)} % ${this.i32(r)})`, ty: "i32" } : { code: `(${this.f32(l)} % ${this.f32(r)})`, ty: "f32" };
    if (op === "/") return { code: `(${this.f32(l)} / ${this.f32(r)})`, ty: "f32" };
    return notLowered(`the operator ${op}`);
  }

  private store(arr: IrExpr, index: IrExpr, value: IrExpr): void {
    const a = this.binding(arr);
    const at = `u32(${this.index(index)})`;
    const raw = this.rawRead(value, a.elem);
    if (raw) { this.push(`${a.w}[${at}] = ${raw};`); return; }
    const v = this.value(value);
    if (a.elem === "f32") { this.push(`${a.w}[${at}] = bitcast<u32>(${this.f32(v)});`); return; }
    if (a.elem === "i32" || a.elem === "u32") { this.push(`${a.w}[${at}] = bitcast<u32>(${this.i32(v)});`); return; }
    return notLowered(`a store into ${a.elem} elements`);
  }

  /** A reduction's update: `acc = fold(acc, value)`, with JavaScript's comparison for min and max. */
  private fold(id: string, values: IrExpr[]): void {
    const acc = this.accs.get(id)!;
    for (const value of values) {
      const v = this.value(value);
      switch (acc.op) {
        case "sum":
          if (acc.ty === "f32") { this.push(`${acc.name} = ${acc.name} + ${this.f32(v)};`); this.push(`${acc.name}_abs = ${acc.name}_abs + abs(${this.f32(v)});`); }
          else this.push(`${acc.name} = auto_add64(${acc.name}, ${v.ty === "u32" ? `vec2<u32>(${v.code}, 0u)` : `auto_i64(${this.i32(v)})`});`);
          break;
        case "sum32": this.push(`${acc.name} = ${acc.name} + ${this.i32(v)};`); break;
        case "or": this.push(`${acc.name} = ${acc.name} | ${this.i32(v)};`); break;
        case "and": this.push(`${acc.name} = ${acc.name} & ${this.i32(v)};`); break;
        case "xor": this.push(`${acc.name} = ${acc.name} ^ ${this.i32(v)};`); break;
        case "min": case "max": {
          // The accumulator's type follows its values: i32 for integers, else f32.
          if (!this.minTypes.has(id)) this.minTypes.set(id, v.ty === "i32" ? "i32" : "f32");
          const t = this.minTypes.get(id)!;
          const x = t === "i32" ? this.i32(v) : this.f32(v);
          this.push(`if (${x} ${acc.op === "min" ? "<" : ">"} ${acc.name}) { ${acc.name} = ${x}; }`);
          break;
        }
      }
    }
  }
  readonly minTypes = new Map<string, "i32" | "f32">();

  stmts(list: IrStmt[]): void { for (const s of list) this.stmt(s); }

  stmt(s: IrStmt): void {
    const update = this.plan.updates.get(s);
    if (update) return this.fold(update.id, update.values);
    switch (s.kind) {
      case "varDecl": {
        if (!s.init) return notLowered("a local without a value");
        const name = wgslName("l", s.localId);
        const affine = (() => { try { const save = this.lines.length; const code = this.index(s.init!); if (this.lines.length !== save) { this.lines.length = save; return null; } return code; } catch { return null; } })();
        const literal = unwrap(s.init).kind === "numLit";
        if (affine !== null && unwrap(s.init).kind !== "seqExpr" && !(literal && this.assigned.has(s.localId))) { this.locals.set(s.localId, { name, ty: "i32" }); this.push(`var ${name}: i32 = ${affine};`); return; }
        if (literal && this.assigned.has(s.localId)) {
          const x = (unwrap(s.init) as IrExpr & { value: number }).value;
          this.locals.set(s.localId, { name, ty: "f32" });
          this.push(`var ${name}: f32 = ${this.lit(x)};`);
          return;
        }
        const v = this.value(s.init);
        this.locals.set(s.localId, { name, ty: v.ty });
        this.push(`var ${name}: ${v.ty === "pair" ? "vec2<f32>" : v.ty} = ${v.code};`);
        return;
      }
      case "assign": {
        const l = this.locals.get(s.localId);
        if (!l) return notLowered(`an assignment of '${nameOf(s.localId)}', which the kernel does not hold`);
        const v = this.value(s.value);
        const code = v.ty === l.ty ? v.code : l.ty === "f32" ? this.f32(v) : l.ty === "i32" ? this.i32(v) : l.ty === "u32" && v.ty === "i32" ? `bitcast<u32>(${v.code})` : notLowered(`'${nameOf(s.localId)}' changes type`);
        this.push(`${l.name} = ${code};`);
        return;
      }
      case "bytesSet": return this.store(s.arr, s.index, s.value);
      case "exprStmt": {
        const e = s.expr;
        if (e.kind === "seqExpr") {
          const st = (e as IrExpr & { stmts: IrStmt[] }).stmts;
          const init = (k: number) => (st[k]?.kind === "varDecl" ? (st[k] as IrStmt & { init: IrExpr }).init : undefined);
          if (st.length === 4 && st[0]!.kind === "varDecl" && st[0]!.localId.startsWith("%setReceiver.") && init(1) && init(2)) return this.store(init(0)!, init(1)!, init(2)!);
        }
        if (e.kind === "bytesIntrinsic" && (e.method === "dvSetFloat32" || e.method === "dvSetUint32" || e.method === "dvSetInt32")) {
          const { w, at } = this.word(e.receiver!, e.args[0]!);
          const v = this.value(e.args[1]!);
          this.push(`${w}[${at}] = bitcast<u32>(${e.method === "dvSetFloat32" ? this.f32(v) : this.i32(v)});`);
          return;
        }
        return notLowered("a statement that is not a store");
      }
      case "if": {
        const c = this.value(s.cond);
        if (c.ty !== "bool") return notLowered("a condition that is not a comparison");
        this.push(`if (${c.code}) {`);
        this.depth++; this.stmts(s.then); this.depth--;
        if (s.else_?.length) { this.push("} else {"); this.depth++; this.stmts(s.else_); this.depth--; }
        this.push("}");
        return;
      }
      case "continue": this.push("continue;"); return;
      case "block": this.stmts((s as IrStmt & { body: IrStmt[] }).body); return;
      case "for": {
        const init = s.init, cond = s.cond, up = s.update;
        if (init?.kind !== "varDecl" || !init.init || cond?.kind !== "bin" || (cond.op !== "<" && cond.op !== "<=")) return notLowered("an inner loop of another shape");
        const step = up?.kind === "assign" && up.value.kind === "bin" && up.value.op === "+" && unwrap(up.value.right).kind === "numLit" ? (unwrap(up.value.right) as IrExpr & { value: number }).value : 0;
        if (!step) return notLowered("an inner loop without a constant step");
        const name = wgslName("k", init.localId);
        const from = this.index(init.init), to = this.index(cond.right);
        this.inner.set(init.localId, name);
        this.push(`for (var ${name}: i32 = ${from}; ${name} ${cond.op} ${to}; ${name} = ${name} + ${step}i) {`);
        this.depth++; this.stmts(s.body); this.depth--;
        this.push("}");
        return;
      }
      default: return notLowered(`a statement of kind ${s.kind}`);
    }
  }
}

const fieldText = (e: IrExpr): string => {
  const f = e as IrExpr & { obj: IrExpr; field: string };
  const o = unwrap(f.obj);
  const base = o.kind === "varRef" ? nameOf(o.localId) : o.kind === "fieldGet" || o.kind === "recordGet" ? fieldText(o) : o.kind;
  return `${base}.${f.field}`;
};
const keyOf = (arr: IrExpr): string => { const a = unwrap(arr); return a.kind === "varRef" ? a.localId : `field:${fieldText(a)}`; };

export interface BuiltKernel { kernel: AutoKernel; wgsl: string[]; nextBinding: number }

/** The kernel of an accepted loop: bindings numbered from `firstBinding`, every array and number the plan binds. */
export function buildKernel(opts: { site: number; mode: "upload" | "shadow"; fnName: string; source: { file: string; line: number }; precision: "exact" | "relaxed";
  guards: string[]; plan: LoopPlan; loop: IrStmt; firstBinding: number; output: AutoKernel["output"]; version: AutoKernel["version"]; allowReadWrite: boolean }): BuiltKernel {
  const { plan, site } = opts;
  let next = opts.firstBinding;
  const start = unwrap(plan.start);
  if (start.kind !== "numLit" || !Number.isInteger((start as IrExpr & { value: number }).value)) notLowered("the loop's start is not an integer literal");
  const name = `auto_${site}`, uniform = `P_${name}`;
  const params = next++;
  const bound = new Map<string, Bound>();
  let arg = 0;
  for (const [key, a] of plan.arrays) {
    if (!a.read && !a.written) continue;
    const narrow = NARROW[a.elem] && !a.word;
    if (!a.word && !narrow && !["f32", "f64", "i32", "u32"].includes(a.elem)) notLowered(`'${a.name}' holds ${a.elem} elements`);
    if (a.written && a.read && !opts.allowReadWrite) notLowered(`'${a.name}' is read and written`);
    if (a.written && (a.elem === "f64" || narrow)) notLowered(`'${a.name}' is written with ${a.elem} elements`);
    if (plan.reads.some((r) => r.array === a.name && r.index.symbolic) && opts.mode === "upload") notLowered(`'${a.name}' is read at an offset the call would have to pass`);
    const b: Bound = { key, name: a.name, arg: arg++, ctor: a.word ? "DataView" : CTOR[a.elem] ?? a.elem, elem: a.elem, binding: next++, access: a.written ? "read_write" : "read",
      ...(a.word ? { word: true } : {}),
      reads: plan.reads.filter((r) => r.array === a.name).map((r) => ({ scale: r.index.scale, min: r.index.min, max: r.index.max, ...(r.index.symbolic || r.index.inner || r.index.symScale ? { symbolic: true } : {}) })),
      writes: plan.writes.filter((w) => w.array === a.name).map((w) => ({ scale: w.index.scale, min: w.index.min, max: w.index.max })),
      w: wgslName(`${name}_a`, key) };
    if (a.elem === "f64") { b.bindingLo = next++; b.wLo = `${b.w}_lo`; b.w = `${b.w}_hi`; }
    bound.set(key, b);
  }
  // Numbers: the ones the body reads (the bound is the call's own argument), lengths computed by the host.
  const bodyText = JSON.stringify((opts.loop as IrStmt & { body: IrStmt[] }).body);
  const scalarKeys = [...plan.scalars.keys()].filter((k) => {
    const sc = plan.scalars.get(k)!;
    if (sc.lengthOf) return bound.has(sc.lengthOf) && bodyText.includes(sc.lengthOf.startsWith("field:") ? "\"length\"" : `"localId":"${sc.lengthOf}"`);
    return k.startsWith("field:") ? bodyText.includes(`"field":"${k.slice(k.lastIndexOf(".") + 1)}"`) : bodyText.includes(`"localId":"${k}"`);
  });
  const scalarNames = new Map(scalarKeys.map((k, j) => [k, `s${j}`]));
  const em = new Emitter(plan, bound, scalarNames, uniform, (opts.loop as IrStmt & { body: IrStmt[] }).body);
  em.stmts((opts.loop as IrStmt & { body: IrStmt[] }).body);
  // Folds: partials per workgroup.
  const folds: AutoKernelFold[] = [];
  const foldDecls: string[] = [], foldCombine: string[] = [], foldModule: string[] = [];
  for (const f of plan.folds) {
    const acc = em.accs.get(f.id)!;
    const ty = acc.op === "min" || acc.op === "max" ? (em.minTypes.get(f.id) ?? "f32") : acc.ty;
    const wty = ty === "u64" ? "vec2<u32>" : ty;
    const identity = acc.op === "sum" ? (ty === "u64" ? "vec2<u32>(0u, 0u)" : "0.0f") : acc.op === "and" ? "-1i" : acc.op === "min" ? (ty === "i32" ? "2147483647i" : "bitcast<f32>(0x7f800000u + rt0)")
      : acc.op === "max" ? (ty === "i32" ? "(-2147483647i - 1i)" : "bitcast<f32>(0xff800000u + rt0)") : "0i";
    const combine = (x: string, y: string) => acc.op === "sum" ? (ty === "u64" ? `auto_add64(${x}, ${y})` : `${x} + ${y}`) : acc.op === "sum32" ? `${x} + ${y}`
      : acc.op === "or" ? `${x} | ${y}` : acc.op === "and" ? `${x} & ${y}` : acc.op === "xor" ? `${x} ^ ${y}` : acc.op === "min" ? `select(${x}, ${y}, ${y} < ${x})` : `select(${x}, ${y}, ${y} > ${x})`;
    const binding = next++;
    const rec: AutoKernelFold = { name: f.name, op: f.op, precision: f.precision, binding, type: ty === "u64" ? "u64" : ty === "i32" ? "i32" : "f32" };
    foldDecls.push(`  var ${acc.name}: ${wty} = ${identity};`);
    // (Module-scope names carry the kernel's name: local ids repeat across functions.)
    const m = `${name}_${acc.name}`;
    foldModule.push(`var<workgroup> wg_${m}: array<${wty}, 64>;`, `@group(0) @binding(${binding}) var<storage, read_write> part_${m}: array<${wty}>;`);
    const tree = (v: string, wg: string, part: string, comb: (x: string, y: string) => string) => [`  ${wg}[lid] = ${v};`, "  workgroupBarrier();",
      "  for (var w = 32u; w > 0u; w = w >> 1u) {", `    if (lid < w) { ${wg}[lid] = ${comb(`${wg}[lid]`, `${wg}[lid + w]`)}; }`, "    workgroupBarrier();", "  }",
      `  if (lid == 0u) { ${part}[wid.y * (${uniform}.rows / 64u) + wid.x] = ${wg}[0]; }`];
    foldCombine.push(...tree(acc.name, `wg_${m}`, `part_${m}`, combine));
    if (acc.op === "sum" && ty === "f32") {
      rec.absBinding = next++;
      foldDecls.push(`  var ${acc.name}_abs: f32 = 0.0f;`);
      foldModule.push(`var<workgroup> wg_${m}_abs: array<f32, 64>;`, `@group(0) @binding(${rec.absBinding}) var<storage, read_write> part_${m}_abs: array<f32>;`);
      foldCombine.push(...tree(`${acc.name}_abs`, `wg_${m}_abs`, `part_${m}_abs`, (x, y) => `${x} + ${y}`));
    }
    folds.push(rec);
  }
  // Inner float accumulations: an inner counted loop assigning `s = s + x` to a local declared outside it.
  let accumulates: AutoKernel["accumulates"];
  const findAcc = (n: unknown): void => {
    if (accumulates || !n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(findAcc); return; }
    const o = n as IrStmt;
    if (o.kind === "for" && o.cond?.kind === "bin" && o.body.some((st) => st.kind === "assign" && JSON.stringify(st.value).includes(`"localId":"${st.localId}"`))) {
      const b = unwrap(o.cond.right), st0 = o.init?.kind === "varDecl" && o.init.init ? unwrap(o.init.init) : null;
      if (b.kind === "numLit" && st0?.kind === "numLit") accumulates = { trips: b.value - st0.value + (o.cond.op === "<=" ? 1 : 0) };
      else {
        const key = b.kind === "varRef" ? b.localId : null, j = key ? scalarKeys.indexOf(key) : -1;
        accumulates = j >= 0 ? { trips: { scalar: j } } : { trips: 1 << 20 };
      }
      return;
    }
    for (const [k2, v] of Object.entries(n)) if (k2 !== "loc" && k2 !== "type" && v && typeof v === "object") findAcc(v);
  };
  findAcc((opts.loop as IrStmt & { body: IrStmt[] }).body);
  const scalars: AutoKernelScalar[] = scalarKeys.map((k) => {
    const sc = plan.scalars.get(k)!;
    return { name: sc.name, int: em.intScalars.has(k), ...(sc.lengthOf ? { lengthOf: bound.get(sc.lengthOf)!.arg } : {}) };
  });
  const size = Math.max(16, Math.ceil((8 + 12 * scalarKeys.length) / 16) * 16);
  const wgsl: string[] = [`// ${name}: ${opts.fnName} (${opts.source.file}:${opts.source.line}), ${opts.mode}, precision ${opts.precision}; generated from the loop's IR`];
  wgsl.push(`struct ${uniform}_T {`, "  n: u32,", "  rows: u32,", ...scalarKeys.flatMap((k) => [`  ${scalarNames.get(k)}_hi: f32,`, `  ${scalarNames.get(k)}_lo: f32,`, `  ${scalarNames.get(k)}_i: i32,`]), "}");
  wgsl.push(`@group(0) @binding(${params}) var<uniform> ${uniform}: ${uniform}_T;`);
  for (const b of bound.values()) {
    wgsl.push(`@group(0) @binding(${b.binding}) var<storage, ${b.access}> ${b.w}: array<${b.elem === "f64" ? "f32" : "u32"}>;`);
    if (b.bindingLo !== undefined) wgsl.push(`@group(0) @binding(${b.bindingLo}) var<storage, read> ${b.wLo}: array<f32>;`);
  }
  wgsl.push(...foldModule);
  wgsl.push("@compute @workgroup_size(64)", `fn ${name}(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) lid: u32, @builtin(workgroup_id) wid: vec3<u32>) {`,
    `  let index = gid.y * ${uniform}.rows + gid.x;`, "  let rt0 = gid.x - gid.x;", ...foldDecls, `  if (index < ${uniform}.n) {`,
    `    let i = ${(start as IrExpr & { value: number }).value}i + i32(index) * ${plan.step}i;`,
    "    for (var once_: i32 = 0; once_ < 1; once_++) {", ...em.lines.map((l) => `  ${l}`), "    }", "  }", ...foldCombine, "}", "");
  return {
    kernel: { site, mode: opts.mode, name, entry: name, function: opts.fnName, source: opts.source, precision: opts.precision,
      tolerance: opts.precision === "relaxed" ? { ulps: 2, abs: 0.000001 } : { ulps: 0, abs: 0 }, workgroupSize: 64,
      start: (start as IrExpr & { value: number }).value, step: plan.step, inclusive: plan.inclusive, params: { binding: params, size },
      arrays: [...bound.values()].map(({ w: _w, wLo: _l, ...b }) => b), scalars, folds, output: opts.output, ...(accumulates && opts.precision === "relaxed" ? { accumulates } : {}), guards: opts.guards, version: opts.version },
    wgsl, nextBinding: next,
  };
}
