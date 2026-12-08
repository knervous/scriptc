/* The SIMD intrinsics library (packages/simd/simd.intrinsics.ts) on the
 * native backend, as backend/wasmgc/simd.ts does it for WasmGC: the
 * library's bodies are never compiled. `prepareNativeSimd` rewrites the
 * module's `v128` class type to the scalar IR kind `v128` (held as
 * `<2 x i64>`: no heap, no refcount, no identity), refuses every use the
 * value type cannot have, and drops the library's members; `emitSimdCall`
 * lowers each static member to LLVM vector instructions.
 *
 * Exactness: every lane operation is the IEEE operation the library's body
 * computes (no fast-math or contract flags, so no fusion and no
 * reassociation). Loads and stores keep the body's typed-array semantics:
 * a lane whose element is out of range (or an index that is not an
 * integer) reads as the body reads it (NaN for float lanes, 0 for integer
 * lanes) and a store to it does nothing. */
import type { IrExpr, IrFunction, IrIntrinsicModule, IrModule, IrStmt, IrType, SrcLoc } from "../../ir/ir.js";
import { intrinsicMemberName, intrinsicModule, isIntrinsicMember } from "../../ir/intrinsic-libraries.js";
import { everyExprChild, everyModuleNode, everyStmtChild, everyTypeChild } from "../../ir/traverse.js";
import type { LlValue, LlvmEmitterContext } from "./expr-context.js";
import { emitBytesData, emitBytesHeaderLength, emitStoredNumber, emitVectorIndex } from "./expr-bytes.js";
import { LlvmUnsupportedError } from "./unsupported.js";

export const V128_T: IrType = { kind: "v128" };
const LL = "<2 x i64>";

type Shape = "v" | "f64" | "i32" | "lane" | "bytes";
interface Member { args: Shape[]; elem?: "f64" | "f32" | "i32" | "u8"; lanes?: number }
const v = (n: number): Member => ({ args: Array<Shape>(n).fill("v") });
const lane = (lanes: number, extra?: Shape): Member => ({ args: extra ? ["v", "lane", extra] : ["v", "lane"], lanes });
const mem = (elem: NonNullable<Member["elem"]>, store: boolean): Member => ({ args: store ? ["bytes", "f64", "v"] : ["bytes", "f64"], elem });

/** The library's static members this backend lowers, with their argument shapes. */
const MEMBERS: Record<string, Member> = {
  "v128.zero": v(0), "v128.available": v(0),
  "v128.load": mem("f32", false), "v128.store": mem("f32", true),
  "v128.loadI32": mem("i32", false), "v128.storeI32": mem("i32", true),
  "v128.loadU8": mem("u8", false), "v128.storeU8": mem("u8", true),
  "v128.loadF64": mem("f64", false), "v128.storeF64": mem("f64", true),
  "v128.loadF32x2": mem("f32", false), "v128.storeF32x2": mem("f32", true),
  "v128.and": v(2), "v128.or": v(2), "v128.xor": v(2), "v128.andnot": v(2), "v128.not": v(1), "v128.bitselect": v(3), "v128.any_true": v(1),
  "f32x4.of": { args: ["f64", "f64", "f64", "f64"] }, "f32x4.splat": { args: ["f64"] },
  "f32x4.extract_lane": lane(4), "f32x4.replace_lane": lane(4, "f64"),
  "i32x4.of": { args: ["i32", "i32", "i32", "i32"] }, "i32x4.splat": { args: ["i32"] },
  "i32x4.extract_lane": lane(4), "i32x4.replace_lane": lane(4, "i32"),
  "f64x2.of": { args: ["f64", "f64"] }, "f64x2.splat": { args: ["f64"] },
  "f64x2.extract_lane": lane(2), "f64x2.replace_lane": lane(2, "f64"),
  "i32x4.shl": { args: ["v", "i32"] }, "i32x4.shr_s": { args: ["v", "i32"] }, "i32x4.shr_u": { args: ["v", "i32"] },
};
for (const op of ["add", "sub", "mul", "div", "min", "max", "eq", "ne", "lt", "le", "gt", "ge"]) MEMBERS[`f32x4.${op}`] = MEMBERS[`f64x2.${op}`] = v(2);
for (const op of ["abs", "neg", "sqrt", "ceil", "floor", "trunc", "nearest"]) MEMBERS[`f32x4.${op}`] = MEMBERS[`f64x2.${op}`] = v(1);
for (const op of ["relaxed_madd", "relaxed_nmadd"]) MEMBERS[`f32x4.${op}`] = v(3);
for (const op of ["convert_i32x4_s", "convert_i32x4_u", "demote_f64x2_zero"]) MEMBERS[`f32x4.${op}`] = v(1);
for (const op of ["pmin", "pmax"]) MEMBERS[`f64x2.${op}`] = v(2);
for (const op of ["promote_low_f32x4", "convert_low_i32x4_s", "convert_low_i32x4_u"]) MEMBERS[`f64x2.${op}`] = v(1);
for (const op of ["add", "sub", "mul", "min_s", "max_s", "eq", "lt_s", "gt_s"]) MEMBERS[`i32x4.${op}`] = v(2);
for (const op of ["trunc_sat_f32x4_s", "all_true", "bitmask"]) MEMBERS[`i32x4.${op}`] = v(1);

/** `cls.method` of a static member call, or null. */
function staticMember(lib: IrIntrinsicModule, callee: string): string | null {
  if (!isIntrinsicMember(lib, callee)) return null;
  const [cls, raw] = intrinsicMemberName(lib, callee).split(".");
  return raw?.startsWith("static:") ? `${cls}.${raw.slice(7)}` : null;
}

const refuse = (what: string, loc?: SrcLoc): never => {
  throw new LlvmUnsupportedError("simd", loc, what, "the SIMD library's values are plain 128-bit values natively: keep them in locals, parameters and returns, and use the library's static operations");
};

/** The module with the library's `v128` class type as the scalar `v128` kind and the library's members dropped
 * (their calls lower in `emitSimdCall`), or the module itself when it does not import the library. */
export function prepareNativeSimd(mod: IrModule): IrModule {
  const lib = intrinsicModule(mod, "simd");
  if (!lib) return mod;
  const vClass = `${lib.tag}v128`;
  const member = (name: string) => isIntrinsicMember(lib, name);
  const retype = <T>(node: T): T => {
    if (Array.isArray(node)) return node.map(retype) as T;
    if (node === null || typeof node !== "object") return node;
    const o = node as Record<string, unknown>;
    if (o["kind"] === "object" && o["className"] === vClass && Object.keys(o).length === 2) return V128_T as T;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(o)) out[key] = key === "loc" ? o[key] : retype(o[key]);
    return out as T;
  };
  const out: IrModule = { ...mod, functions: mod.functions.filter((f) => !member(f.name)).map((f) => retype(f)) };
  if (mod.classes) out.classes = mod.classes.filter((c) => !member(c.name)).map((c) => retype(c));
  if (mod.globals) out.globals = retype(mod.globals);
  if (mod.records) out.records = retype(mod.records);
  if (mod.unions) out.unions = retype(mod.unions);
  const isV = (t: IrType | undefined) => t?.kind === "v128";
  let fnLoc: SrcLoc | undefined;
  const checkCall = (e: IrExpr & { kind: "call" }) => {
    const name = staticMember(lib, e.callee);
    if (!member(e.callee)) return;
    const shape = name !== null ? MEMBERS[name] : undefined;
    if (!name || !shape) return refuse(`SIMD library member ${intrinsicMemberName(lib, e.callee)} (only its static operations lower)`, e.loc);
    if (e.args.length !== shape.args.length) return refuse(`SIMD operation ${name} with ${e.args.length} arguments`, e.loc);
    shape.args.forEach((s, i) => {
      const a = e.args[i]!;
      if (s === "v" ? !isV(a.type) : s === "bytes" ? a.type.kind !== "bytes" || a.type.elem !== shape.elem : a.type.kind !== "f64")
        refuse(`SIMD operation ${name}: argument ${i + 1} has type ${a.type.kind === "bytes" ? `${a.type.elem} typed array` : a.type.kind}`, a.loc ?? e.loc);
      if (s === "lane" && !(a.kind === "numLit" && Number.isInteger(a.value) && a.value >= 0 && a.value < shape.lanes!))
        refuse(`SIMD lane index must be an integer literal in [0, ${shape.lanes})`, a.loc ?? e.loc);
    });
  };
  const VALUE_PARENTS = new Set(["call", "callValue"]);
  const STMT_PARENTS = new Set(["varDecl", "assign", "return", "exprStmt"]);
  const vChild = (c: IrExpr) => !isV(c.type);
  everyModuleNode(out, {
    expr(e) {
      if ((e as { fnName?: string }).fnName !== undefined && member((e as { fnName: string }).fnName))
        refuse("a SIMD library member as a function value", e.loc ?? fnLoc);
      const cls = (e as { className?: string }).className;
      if (typeof cls === "string" && member(cls)) refuse(`the SIMD library class ${cls.slice(lib.tag.length)} as a value`, e.loc ?? fnLoc);
      if (e.kind === "call") checkCall(e);
      if (isV(e.type) && !(e.kind === "varRef" || e.kind === "call" || e.kind === "callValue"))
        refuse(`a v128 value in a ${e.kind} expression (v128 has no identity or properties)`, e.loc ?? fnLoc);
      if (!VALUE_PARENTS.has(e.kind) && !everyExprChild(e, vChild, () => true))
        refuse(`a v128 operand of ${e.kind} (v128 has no identity or properties)`, e.loc ?? fnLoc);
      return true;
    },
    stmt(s) {
      if (!STMT_PARENTS.has(s.kind) && !everyStmtChild(s, vChild, () => true))
        refuse(`a v128 value in a ${s.kind} statement`, (s as IrStmt & { loc?: SrcLoc }).loc ?? fnLoc);
      return true;
    },
    type(t, loc) {
      if (t.kind !== "func" && !everyTypeChild(t, (c) => !isV(c)))
        refuse(`v128 inside a ${t.kind} type (arrays, unions, records and collections of v128 are not supported)`, loc);
      return true;
    },
  });
  const check = (f: IrFunction) => {
    fnLoc = f.loc;
    for (const c of f.captures ?? []) if (isV(c.type)) refuse(`a closure capturing the v128 ${c.name ?? "value"}`, f.loc);
  };
  out.functions.forEach(check);
  for (const c of out.classes ?? []) for (const f of c.fields) if (isV(f.type)) refuse(`a v128 class field (${c.jsName ?? c.name}.${f.name})`, c.loc);
  return out;
}

/** Whether `callee` is a member of the module's SIMD library. */
export function isSimdCall(host: LlvmEmitterContext, callee: string): boolean {
  const lib = simdLib(host);
  return lib !== null && isIntrinsicMember(lib, callee);
}

const libs = new WeakMap<object, IrIntrinsicModule | null>();
function simdLib(host: LlvmEmitterContext): IrIntrinsicModule | null {
  if (!libs.has(host.mod)) libs.set(host.mod, intrinsicModule(host.mod, "simd"));
  return libs.get(host.mod) ?? null;
}

const VEC = { f64: "<2 x double>", f32: "<4 x float>", i32: "<4 x i32>", i8: "<16 x i8>", i64: LL } as const;
type Vec = keyof typeof VEC;
const ELEM = { f64: { ty: "double", size: 8, pass: "0x7FF8000000000000" }, f32: { ty: "float", size: 4, pass: "0x7FF8000000000000" }, i32: { ty: "i32", size: 4, pass: "0" }, u8: { ty: "i8", size: 1, pass: "0" } } as const;

/** The call's value, or null when it is not a SIMD library call. */
export function emitSimdCall(host: LlvmEmitterContext, e: IrExpr & { kind: "call" }): LlValue | null {
  const lib = simdLib(host);
  if (!lib || !isIntrinsicMember(lib, e.callee)) return null;
  const name = staticMember(lib, e.callee);
  if (name === null || MEMBERS[name] === undefined) return refuse(`SIMD library member ${intrinsicMemberName(lib, e.callee)}`, e.loc);
  const B = host.B;
  const op = (text: string): string => { const t = B.tmp(); B.line(`${t} = ${text}`); return t; };
  const declare = (fn: string, ret: string, params: string[]) => host.declare(`declare ${ret} @${fn}(${params.join(", ")})`);
  const intrinsic = (fn: string, ret: string, args: [string, string][]): string => {
    declare(fn, ret, args.map(([t]) => t));
    return op(`call ${ret} @${fn}(${args.map(([t, x]) => `${t} ${x}`).join(", ")})`);
  };
  /** A v128 SSA value viewed as `as`. */
  const view = (x: string, as: Vec): string => (as === "i64" ? x : op(`bitcast ${LL} ${x} to ${VEC[as]}`));
  const pack = (x: string, from: Vec): LlValue => ({ name: from === "i64" ? x : op(`bitcast ${VEC[from]} ${x} to ${LL}`), type: V128_T });
  const arg = (i: number): string => host.emitExpr(e.args[i]!).name;
  // A lane holds a number as Float64Array storage does: an undefined (the reserved undefined NaN) is an ordinary NaN. f32's
  // rounding makes it one by itself.
  const num = (i: number): string => (cls === "f64x2" ? emitStoredNumber(host, arg(i), e.args[i]!) : arg(i));
  const int = (i: number): string => { const x = host.emitExpr(e.args[i]!); return host.emitToUint32(x.name, e.args[i]!, x.uint32); };
  const laneOf = (i: number): number => (e.args[i] as IrExpr & { value: number }).value;
  const f32 = (d: string) => op(`fptrunc double ${d} to float`);
  const build = (ty: Vec, elemTy: string, xs: string[]): string =>
    xs.reduce((acc, x, i) => op(`insertelement ${VEC[ty]} ${acc}, ${elemTy} ${x}, i32 ${i}`), "poison");
  const [cls, method] = name.split(".") as [string, string];
  const unary = (ty: Vec, text: (x: string) => string): LlValue => pack(op(text(view(arg(0), ty))), ty);
  const binary = (ty: Vec, text: (a: string, b: string) => string): LlValue => {
    const a = view(arg(0), ty);
    return pack(op(text(a, view(arg(1), ty))), ty);
  };
  const fty = cls === "f64x2" ? "f64" : "f32";
  const fvec = VEC[fty], fsuf = cls === "f64x2" ? "v2f64" : "v4f32", lanes = cls === "f64x2" ? 2 : 4;
  const cmp = (pred: string, ty: Vec, cmpOp: "fcmp" | "icmp"): LlValue => {
    const n = ty === "f64" ? 2 : 4, ity = ty === "f64" ? "i64" : "i32";
    const a = view(arg(0), ty), b = view(arg(1), ty);
    return pack(op(`sext <${n} x i1> ${op(`${cmpOp} ${pred} ${VEC[ty]} ${a}, ${b}`)} to <${n} x ${ity}>`), ty === "f64" ? "i64" : "i32");
  };
  const boolOut = (x: string): LlValue => ({ name: x, type: e.type });
  const numOut = (d: string, uint32?: string): LlValue => (uint32 ? { name: d, type: e.type, uint32 } : { name: d, type: e.type });

  if (cls === "v128") switch (method) {
    case "zero": return { name: "zeroinitializer", type: V128_T };
    case "available": return boolOut("true");
    case "and": return binary("i64", (a, b) => `and ${LL} ${a}, ${b}`);
    case "or": return binary("i64", (a, b) => `or ${LL} ${a}, ${b}`);
    case "xor": return binary("i64", (a, b) => `xor ${LL} ${a}, ${b}`);
    case "andnot": return binary("i64", (a, b) => `and ${LL} ${a}, ${op(`xor ${LL} ${b}, splat (i64 -1)`)}`);
    case "not": return unary("i64", (a) => `xor ${LL} ${a}, splat (i64 -1)`);
    case "bitselect": {
      const a = arg(0), b = arg(1), m = arg(2);
      return { name: op(`or ${LL} ${op(`and ${LL} ${a}, ${m}`)}, ${op(`and ${LL} ${b}, ${op(`xor ${LL} ${m}, splat (i64 -1)`)}`)}`), type: V128_T };
    }
    case "any_true": return boolOut(op(`icmp ne i128 ${op(`bitcast ${LL} ${arg(0)} to i128`)}, 0`));
    default: return memory(host, e, method, op);
  }
  if (cls === "f32x4" || cls === "f64x2") switch (method) {
    case "of": { const xs = e.args.map((_, i) => num(i)); return pack(build(fty, ELEM[fty].ty, fty === "f32" ? xs.map(f32) : xs), fty); }
    case "splat": { const x = num(0), s = fty === "f32" ? f32(x) : x; return pack(build(fty, ELEM[fty].ty, Array<string>(lanes).fill(s)), fty); }
    case "extract_lane": {
      const x = op(`extractelement ${fvec} ${view(arg(0), fty)}, i32 ${laneOf(1)}`);
      return numOut(fty === "f32" ? op(`fpext float ${x} to double`) : x);
    }
    case "replace_lane": {
      const a = view(arg(0), fty), x = num(2);
      return pack(op(`insertelement ${fvec} ${a}, ${ELEM[fty].ty} ${fty === "f32" ? f32(x) : x}, i32 ${laneOf(1)}`), fty);
    }
    case "add": case "sub": case "mul": case "div": return binary(fty, (a, b) => `f${method} ${fvec} ${a}, ${b}`);
    // Math.min/Math.max: NaN when either lane is NaN, -0 below +0.
    case "min": case "max": return binary(fty, (a, b) => { declare(`llvm.${method === "min" ? "minimum" : "maximum"}.${fsuf}`, fvec, [fvec, fvec]); return `call ${fvec} @llvm.${method === "min" ? "minimum" : "maximum"}.${fsuf}(${fvec} ${a}, ${fvec} ${b})`; });
    case "pmin": return binary(fty, (a, b) => `select <2 x i1> ${op(`fcmp olt ${fvec} ${b}, ${a}`)}, ${fvec} ${b}, ${fvec} ${a}`);
    case "pmax": return binary(fty, (a, b) => `select <2 x i1> ${op(`fcmp olt ${fvec} ${a}, ${b}`)}, ${fvec} ${b}, ${fvec} ${a}`);
    case "neg": return unary(fty, (a) => `fneg ${fvec} ${a}`);
    case "abs": case "sqrt": case "ceil": case "floor": case "trunc": case "nearest": {
      const fn = `llvm.${method === "abs" ? "fabs" : method === "nearest" ? "roundeven" : method}.${fsuf}`;
      declare(fn, fvec, [fvec]);
      return unary(fty, (a) => `call ${fvec} @${fn}(${fvec} ${a})`);
    }
    // a * b + c with two roundings (never fused): what the body computes.
    case "relaxed_madd": case "relaxed_nmadd": {
      const a = view(arg(0), "f32"), b = view(arg(1), "f32"), c = view(arg(2), "f32");
      const p = op(`fmul ${fvec} ${a}, ${b}`);
      return pack(op(method === "relaxed_madd" ? `fadd ${fvec} ${p}, ${c}` : `fsub ${fvec} ${c}, ${p}`), "f32");
    }
    case "eq": return cmp("oeq", fty, "fcmp");
    case "ne": return cmp("une", fty, "fcmp");
    case "lt": return cmp("olt", fty, "fcmp");
    case "le": return cmp("ole", fty, "fcmp");
    case "gt": return cmp("ogt", fty, "fcmp");
    case "ge": return cmp("oge", fty, "fcmp");
    case "convert_i32x4_s": return pack(op(`sitofp <4 x i32> ${view(arg(0), "i32")} to <4 x float>`), "f32");
    case "convert_i32x4_u": return pack(op(`uitofp <4 x i32> ${view(arg(0), "i32")} to <4 x float>`), "f32");
    case "demote_f64x2_zero": {
      const d = op(`fptrunc <2 x double> ${view(arg(0), "f64")} to <2 x float>`);
      return pack(op(`shufflevector <2 x float> ${d}, <2 x float> zeroinitializer, <4 x i32> <i32 0, i32 1, i32 2, i32 3>`), "f32");
    }
    case "promote_low_f32x4": {
      const lo = op(`shufflevector <4 x float> ${view(arg(0), "f32")}, <4 x float> poison, <2 x i32> <i32 0, i32 1>`);
      return pack(op(`fpext <2 x float> ${lo} to <2 x double>`), "f64");
    }
    case "convert_low_i32x4_s": case "convert_low_i32x4_u": {
      const lo = op(`shufflevector <4 x i32> ${view(arg(0), "i32")}, <4 x i32> poison, <2 x i32> <i32 0, i32 1>`);
      return pack(op(`${method.endsWith("_s") ? "sitofp" : "uitofp"} <2 x i32> ${lo} to <2 x double>`), "f64");
    }
  }
  if (cls === "i32x4") switch (method) {
    case "of": { const xs = e.args.map((_, i) => int(i)); return pack(build("i32", "i32", xs), "i32"); }
    case "splat": { const x = int(0); return pack(build("i32", "i32", [x, x, x, x]), "i32"); }
    case "extract_lane": {
      const x = op(`extractelement <4 x i32> ${view(arg(0), "i32")}, i32 ${laneOf(1)}`);
      return numOut(op(`sitofp i32 ${x} to double`));
    }
    case "replace_lane": { const a = view(arg(0), "i32"), x = int(2); return pack(op(`insertelement <4 x i32> ${a}, i32 ${x}, i32 ${laneOf(1)}`), "i32"); }
    case "add": case "sub": case "mul": return binary("i32", (a, b) => `${method} <4 x i32> ${a}, ${b}`);
    case "min_s": case "max_s": {
      const fn = `llvm.${method === "min_s" ? "smin" : "smax"}.v4i32`;
      declare(fn, "<4 x i32>", ["<4 x i32>", "<4 x i32>"]);
      return binary("i32", (a, b) => `call <4 x i32> @${fn}(<4 x i32> ${a}, <4 x i32> ${b})`);
    }
    case "shl": case "shr_s": case "shr_u": {
      const a = view(arg(0), "i32"), n = op(`and i32 ${int(1)}, 31`);
      const s = build("i32", "i32", [n, n, n, n]);
      return pack(op(`${method === "shl" ? "shl" : method === "shr_s" ? "ashr" : "lshr"} <4 x i32> ${a}, ${s}`), "i32");
    }
    case "eq": return cmp("eq", "i32", "icmp");
    case "lt_s": return cmp("slt", "i32", "icmp");
    case "gt_s": return cmp("sgt", "i32", "icmp");
    case "trunc_sat_f32x4_s": {
      declare("llvm.fptosi.sat.v4i32.v4f32", "<4 x i32>", ["<4 x float>"]);
      return pack(op(`call <4 x i32> @llvm.fptosi.sat.v4i32.v4f32(<4 x float> ${view(arg(0), "f32")})`), "i32");
    }
    case "all_true": {
      const nz = op(`icmp ne <4 x i32> ${view(arg(0), "i32")}, zeroinitializer`);
      return boolOut(intrinsic("llvm.vector.reduce.and.v4i1", "i1", [["<4 x i1>", nz]]));
    }
    case "bitmask": {
      const neg = op(`icmp slt <4 x i32> ${view(arg(0), "i32")}, zeroinitializer`);
      const bits = op(`zext i4 ${op(`bitcast <4 x i1> ${neg} to i4`)} to i32`);
      return numOut(op(`uitofp i32 ${bits} to double`), bits);
    }
  }
  return refuse(`SIMD operation ${name}`, e.loc);
}

/** v128 loads and stores: an in-bounds integer index takes one vector access; any other index reads each lane as
 * the body does (NaN or 0 out of range) and stores only the lanes in range. */
function memory(host: LlvmEmitterContext, e: IrExpr & { kind: "call" }, method: string, op: (t: string) => string): LlValue {
  const B = host.B;
  const shape = MEMBERS[`v128.${method}`]!;
  const el = ELEM[shape.elem!];
  const count = method.endsWith("F32x2") ? 2 : 16 / el.size;
  const store = method.startsWith("store");
  // The receiver is read borrowed, as an element access reads it: no retain for the access.
  const recv = host.emitReadReceiver(e.args[0]!).name;
  const indexValue = host.emitExpr(e.args[1]!), index = indexValue.name;
  const value = store ? host.emitExpr(e.args[2]!).name : null;
  const sz = host.sizeType;
  const len = emitBytesHeaderLength(host, recv);
  const data = emitBytesData(host, recv);
  const wideLen = sz === "i64" ? len : op(`zext ${sz} ${len} to i64`);
  const { at: k, integral, ok } = emitVectorIndex(host, indexValue, e.args[1]!);
  const fast = op(`and i1 ${ok}, ${op(`icmp sle i64 ${op(`add i64 ${k}, ${count}`)}, ${wideLen}`)}`);
  const vty = `<${count} x ${el.ty}>`;
  const kk = sz === "i64" ? k : op(`trunc i64 ${k} to ${sz}`);
  const fastL = B.newLabel("simd.fast"), slowL = B.newLabel("simd.slow"), done = B.newLabel("simd.done");
  B.condBr(fast, fastL, slowL);
  // The lanes of a vector (view `vty`) for a store.
  const lanesOf = (x: string): string => {
    if (count * el.size === 16) return op(`bitcast ${LL} ${x} to ${vty}`);
    const full = op(`bitcast ${LL} ${x} to <4 x float>`);
    return op(`shufflevector <4 x float> ${full}, <4 x float> poison, <2 x i32> <i32 0, i32 1>`);
  };
  const widen = (x: string): string => {
    if (count * el.size === 16) return op(`bitcast ${vty} ${x} to ${LL}`);
    const full = op(`shufflevector <2 x float> ${x}, <2 x float> zeroinitializer, <4 x i32> <i32 0, i32 1, i32 2, i32 3>`);
    return op(`bitcast <4 x float> ${full} to ${LL}`);
  };
  B.startBlock(fastL);
  const at = op(`getelementptr inbounds ${el.ty}, ptr ${data}, ${sz} ${kk}`);
  let fastV = "";
  if (value !== null) B.line(`store ${vty} ${lanesOf(value)}, ptr ${at}, align ${el.size}`);
  else fastV = widen(op(`load ${vty}, ptr ${at}, align ${el.size}`));
  const fastEnd = B.currentLabel();
  B.br(done);
  B.startBlock(slowL);
  // Lane i is element index + i when that is an integer in [0, length).
  const lenD = op(`uitofp ${sz} ${len} to double`);
  const valid = (i: number): string =>
    op(`and i1 ${integral ?? "true"}, ${op(`and i1 ${op(`fcmp oge double ${op(`fadd double ${index}, ${i}.0`)}, 0.0`)}, ${op(`fcmp olt double ${op(`fadd double ${index}, ${i}.0`)}, ${lenD}`)}`)}`);
  let slowV = "";
  if (value !== null) {
    const xs = lanesOf(value);
    for (let i = 0; i < count; i++) {
      const yes = B.newLabel("simd.lane"), next = B.newLabel("simd.next");
      const ok = valid(i);
      B.condBr(ok, yes, next);
      B.startBlock(yes);
      const p = op(`getelementptr ${el.ty}, ptr ${data}, i64 ${op(`add i64 ${k}, ${i}`)}`);
      B.line(`store ${el.ty} ${op(`extractelement ${vty} ${xs}, i32 ${i}`)}, ptr ${p}, align ${el.size}`);
      B.br(next);
      B.startBlock(next);
    }
  } else {
    // No element when the length is 0; otherwise each lane loads a clamped element and keeps it only when in range.
    const lanes: string[] = [];
    const last = op(`sub i64 ${wideLen}, 1`);
    const empty = op(`icmp slt i64 ${last}, 0`);
    const someL = B.newLabel("simd.some"), joinL = B.newLabel("simd.join");
    const noneEnd = B.currentLabel();
    B.condBr(empty, joinL, someL);
    B.startBlock(someL);
    host.declare("declare i64 @llvm.smax.i64(i64, i64)");
    host.declare("declare i64 @llvm.smin.i64(i64, i64)");
    for (let i = 0; i < count; i++) {
      const j = op(`call i64 @llvm.smin.i64(i64 ${op(`call i64 @llvm.smax.i64(i64 ${op(`add i64 ${k}, ${i}`)}, i64 0)`)}, i64 ${last})`);
      const x = op(`load ${el.ty}, ptr ${op(`getelementptr inbounds ${el.ty}, ptr ${data}, i64 ${j}`)}, align ${el.size}`);
      lanes.push(op(`select i1 ${valid(i)}, ${el.ty} ${x}, ${el.ty} ${el.pass}`));
    }
    const built = lanes.reduce((acc, x, i) => op(`insertelement ${vty} ${acc}, ${el.ty} ${x}, i32 ${i}`), "poison");
    const someEnd = B.currentLabel();
    B.br(joinL);
    B.startBlock(joinL);
    const passVec = `<${Array.from({ length: count }, () => `${el.ty} ${el.pass}`).join(", ")}>`;
    slowV = widen(op(`phi ${vty} [ ${passVec}, %${noneEnd} ], [ ${built}, %${someEnd} ]`));
  }
  const slowEnd = B.currentLabel();
  B.br(done);
  B.startBlock(done);
  if (value !== null) return { name: "", type: e.type };
  return { name: op(`phi ${LL} [ ${fastV}, %${fastEnd} ], [ ${slowV}, %${slowEnd} ]`), type: V128_T };
}
