/* The math3d library's typed 4×4 products (packages/intrinsics/math3d.ts, `mulF32` and `mulF64`) as straight-line
 * `<2 x double>` code, as backend/wasmgc/math3d.ts lowers them: one check per operand that its 16 elements are in
 * bounds at an integer offset, then loads and stores at constant offsets from the three element pointers. Each call
 * keeps the bodies' order, which is the scalar product's:
 * - all of `a` is loaded first;
 * - each column of `b` is loaded just before that column of `dst` is stored;
 * - each lane sums ((c0·b0 + c1·b1) + c2·b2) + c3·b3 with unfused IEEE operations (no fast-math flags);
 * - f32 elements are promoted exactly, and each store rounds once.
 * So `dst` may overlap `a` or `b` anywhere, and the result is the scalar JavaScript's bits. When a check fails the
 * call runs the member's body (compiled over the simd library), which keeps the typed-array semantics of every lane.
 * Only calls whose arguments are pure reads lower (locals, literals, narrowed locals), so the fallback reads the
 * same values again. */
import type { IrExpr } from "../../ir/ir.js";
import { intrinsicMemberName, intrinsicModule, isIntrinsicMember } from "../../ir/intrinsic-libraries.js";
import type { LlValue, LlvmEmitterContext } from "./expr-context.js";
import { emitBytesData, emitBytesHeaderLength } from "./expr-bytes.js";

const MEMBERS: Readonly<Record<string, "f32" | "f64">> = { mulF32: "f32", mulF64: "f64" };
/** Calls whose fallback (the member's body) is being emitted. */
const active = new WeakSet<IrExpr>();
const libs = new WeakMap<object, ReturnType<typeof intrinsicModule>>();

/** An argument the fallback can read again: a local, a literal, or a union narrowed to one of its arms. */
const pure = (a: IrExpr): boolean =>
  a.kind === "varRef" || a.kind === "numLit" || (a.kind === "unionNarrow" && pure((a as IrExpr & { value: IrExpr }).value));

/** The element kind of a call to a lowered typed product, or null. */
function product(host: LlvmEmitterContext, e: IrExpr & { kind: "call" }): "f32" | "f64" | null {
  if (!libs.has(host.mod)) libs.set(host.mod, intrinsicModule(host.mod, "math3d"));
  const lib = libs.get(host.mod) ?? null;
  // Natively the products lower only where the simd library does (v128.available() is true there).
  if (!lib || !isIntrinsicMember(lib, e.callee) || intrinsicModule(host.mod, "simd") === null) return null;
  // A version of the member (versionParameters: `mulF32.i32` takes int32 offsets) is the member.
  const kind = MEMBERS[intrinsicMemberName(lib, e.callee).split(".")[0]!];
  if (!kind || e.args.length !== 6 || !e.args.every(pure)) return null;
  const storage = (a: IrExpr) => a.type.kind === "bytes" && a.type.elem === kind;
  return storage(e.args[0]!) && storage(e.args[2]!) && storage(e.args[4]!) ? kind : null;
}

/** The call's value (void), or null when it is not a lowered typed product. */
export function emitMath3dCall(host: LlvmEmitterContext, e: IrExpr & { kind: "call" }, body: () => LlValue): LlValue | null {
  const kind = active.has(e) ? null : product(host, e);
  if (kind === null) return null;
  const B = host.B;
  const op = (text: string): string => { const t = B.tmp(); B.line(`${t} = ${text}`); return t; };
  const f32 = kind === "f32", ty = f32 ? "float" : "double", size = f32 ? 4 : 8, sz = host.sizeType;
  host.declare("declare i64 @llvm.fptosi.sat.i64.f64(double)");
  // Operands in argument order (dst, a, b): an element pointer, and whether 16 elements fit at an integer offset.
  const operand = (array: IrExpr, offset: IrExpr): { at: string; ok: string } => {
    const recv = host.emitReadReceiver(array).name, index = host.emitExpr(offset).name;
    const len = op(`uitofp ${sz} ${emitBytesHeaderLength(host, recv)} to double`);
    const k = op(`call i64 @llvm.fptosi.sat.i64.f64(double ${index})`);
    const integral = op(`fcmp oeq double ${op(`sitofp i64 ${k} to double`)}, ${index}`);
    const fits = op(`and i1 ${op(`fcmp oge double ${index}, 0.0`)}, ${op(`fcmp ole double ${op(`fadd double ${index}, 16.0`)}, ${len}`)}`);
    const data = emitBytesData(host, recv);
    return { at: op(`getelementptr ${ty}, ptr ${data}, i64 ${k}`), ok: op(`and i1 ${integral}, ${fits}`) };
  };
  const d = operand(e.args[0]!, e.args[1]!), a = operand(e.args[2]!, e.args[3]!), b = operand(e.args[4]!, e.args[5]!);
  const ok = op(`and i1 ${d.ok}, ${op(`and i1 ${a.ok}, ${b.ok}`)}`);
  const fast = B.newLabel("mat4.fast"), slow = B.newLabel("mat4.body"), done = B.newLabel("mat4.done");
  B.condBr(ok, fast, slow);
  B.startBlock(fast);
  const V = "<2 x double>";
  const at = (p: string, element: number) => (element === 0 ? p : op(`getelementptr inbounds ${ty}, ptr ${p}, i64 ${element}`));
  // a: eight lane pairs (elements 2r, 2r + 1).
  const pairs: string[] = [];
  for (let r = 0; r < 8; r++) {
    const x = op(`load <2 x ${ty}>, ptr ${at(a.at, r * 2)}, align ${size}`);
    pairs.push(f32 ? op(`fpext <2 x float> ${x} to ${V}`) : x);
  }
  for (let col = 0; col < 4; col++) {
    const splats: string[] = [];
    for (let k = 0; k < 4; k++) {
      const x = op(`load ${ty}, ptr ${at(b.at, col * 4 + k)}, align ${size}`);
      const wide = f32 ? op(`fpext float ${x} to double`) : x;
      splats.push(op(`shufflevector ${V} ${op(`insertelement ${V} poison, double ${wide}, i32 0`)}, ${V} poison, <2 x i32> zeroinitializer`));
    }
    for (const half of [0, 1]) {
      // Rows 2·half and 2·half + 1: a's pairs half, half + 2, half + 4, half + 6 are columns 0..3 of those rows.
      let sum = op(`fmul ${V} ${pairs[half]!}, ${splats[0]!}`);
      for (let c = 1; c < 4; c++) sum = op(`fadd ${V} ${sum}, ${op(`fmul ${V} ${pairs[half + 2 * c]!}, ${splats[c]!}`)}`);
      const out = f32 ? op(`fptrunc ${V} ${sum} to <2 x float>`) : sum;
      B.line(`store <2 x ${ty}> ${out}, ptr ${at(d.at, col * 4 + half * 2)}, align ${size}`);
    }
  }
  B.br(done);
  B.startBlock(slow);
  active.add(e);
  try { body(); } finally { active.delete(e); }
  B.br(done);
  B.startBlock(done);
  return { name: "", type: e.type };
}
