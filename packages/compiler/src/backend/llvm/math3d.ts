/* The math3d library's typed 4×4 products (packages/intrinsics/math3d.ts) as vector code, as backend/wasmgc/math3d.ts
 * lowers them: `mulF32` and `mulF64` in `<2 x double>` lanes (exact), `mulF32Lanes`, `batchLeftLanes` and
 * `batchRightLanes` in `<4 x float>` lanes (fastMath). One check per operand that its elements are in bounds at an
 * integer offset, then loads and stores at constant offsets from the element pointers. A call whose operands are not
 * all in range stores nothing and answers false, as the members' bodies do, and the library runs its scalar product.
 * Each call keeps the bodies' order, which is the scalar product's:
 * - a single product loads all of `a` first, and each column of `b` just before that column of `dst` is stored;
 * - a batch loads the matrix its products share once; with `a` shared each column of `b` is loaded just before that
 *   column of `dst` is stored, and with `b` shared all of one `a` before its `dst`;
 * - each lane sums ((c0·b0 + c1·b1) + c2·b2) + c3·b3 with unfused IEEE operations (no fast-math flags);
 * - in double lanes f32 elements are promoted exactly, and each store rounds once.
 * So `dst` may overlap `a` or `b` as it may in the bodies, and the result has their bits. Only calls whose arguments
 * are pure reads lower (locals, literals, narrowed locals). */
import { BOOL, type IrExpr } from "../../ir/ir.js";
import { intrinsicMemberName, intrinsicModule, isIntrinsicMember } from "../../ir/intrinsic-libraries.js";
import type { LlValue, LlvmEmitterContext } from "./expr-context.js";
import { emitBytesData, emitBytesHeaderLength, emitVectorIndex } from "./expr-bytes.js";

type Kind = "f32" | "f64" | "lanes" | "batchLeft" | "batchRight";
const MEMBERS: Readonly<Record<string, Kind>> = { mulF32: "f32", mulF64: "f64", mulF32Lanes: "lanes", batchLeftLanes: "batchLeft", batchRightLanes: "batchRight" };
const libs = new WeakMap<object, ReturnType<typeof intrinsicModule>>();

const pure = (a: IrExpr): boolean =>
  a.kind === "varRef" || a.kind === "numLit" || (a.kind === "unionNarrow" && pure((a as IrExpr & { value: IrExpr }).value));

/** The kind of a call to a lowered typed product, or null. */
function product(host: LlvmEmitterContext, e: IrExpr & { kind: "call" }): Kind | null {
  if (!libs.has(host.mod)) libs.set(host.mod, intrinsicModule(host.mod, "math3d"));
  const lib = libs.get(host.mod) ?? null;
  // Natively the products lower only where the simd library does (v128.available() is true there).
  if (!lib || !isIntrinsicMember(lib, e.callee) || intrinsicModule(host.mod, "simd") === null) return null;
  // A version of the member (versionParameters: `mulF32.i32` takes int32 offsets) is the member.
  const kind = MEMBERS[intrinsicMemberName(lib, e.callee).split(".")[0]!];
  if (!kind || e.args.length !== (kind === "batchLeft" || kind === "batchRight" ? 7 : 6) || !e.args.every(pure)) return null;
  const elem = kind === "f64" ? "f64" : "f32";
  const storage = (a: IrExpr) => a.type.kind === "bytes" && a.type.elem === elem;
  return storage(e.args[0]!) && storage(e.args[2]!) && storage(e.args[4]!) ? kind : null;
}

/** The call's value (whether it computed), or null when it is not a lowered typed product. */
export function emitMath3dCall(host: LlvmEmitterContext, e: IrExpr & { kind: "call" }): LlValue | null {
  const kind = product(host, e);
  if (kind === null) return null;
  const B = host.B, sz = host.sizeType;
  const op = (text: string): string => { const t = B.tmp(); B.line(`${t} = ${text}`); return t; };
  const and = (x: string, y: string): string => op(`and i1 ${x}, ${y}`);
  const ty = kind === "f64" ? "double" : "float", size = kind === "f64" ? 8 : 4;
  // Operands in argument order: an element pointer, and whether `elements` of them fit at an integer offset.
  const operand = (k: number): { at: string; ok: (elements: string) => string } => {
    const recv = host.emitReadReceiver(e.args[k]!).name, index = emitVectorIndex(host, host.emitExpr(e.args[k + 1]!), e.args[k + 1]!);
    const len = emitBytesHeaderLength(host, recv), wide = sz === "i64" ? len : op(`zext ${sz} ${len} to i64`);
    const data = emitBytesData(host, recv);
    return {
      at: op(`getelementptr ${ty}, ptr ${data}, i64 ${index.at}`),
      ok: (elements) => and(index.ok, op(`icmp sle i64 ${op(`add i64 ${index.at}, ${elements}`)}, ${wide}`)),
    };
  };
  const d = operand(0), a = operand(2), b = operand(4);
  const batch = kind === "batchLeft" || kind === "batchRight";
  const n = batch ? emitVectorIndex(host, host.emitExpr(e.args[6]!), e.args[6]!) : null;
  const run = n !== null ? op(`mul i64 ${n.at}, 16`) : "16";
  let ok = and(d.ok(run), and(a.ok(kind === "batchLeft" ? "16" : run), b.ok(kind === "batchRight" ? "16" : run)));
  if (n !== null) ok = and(ok, n.ok);
  const fast = B.newLabel("mat4.fast"), done = B.newLabel("mat4.done");
  B.condBr(ok, fast, done);
  B.startBlock(fast);
  const wide = kind === "f32" || kind === "f64", V = wide ? "<2 x double>" : "<4 x float>", lane = wide ? "double" : "float";
  const at = (p: string, element: number) => (element === 0 ? p : op(`getelementptr inbounds ${ty}, ptr ${p}, i64 ${element}`));
  const splat = (p: string, element: number): string => {
    const x = op(`load ${ty}, ptr ${at(p, element)}, align ${size}`), value = kind === "f32" ? op(`fpext float ${x} to double`) : x;
    return op(`shufflevector ${V} ${op(`insertelement ${V} poison, ${lane} ${value}, i32 0`)}, ${V} poison, <${wide ? 2 : 4} x i32> zeroinitializer`);
  };
  const sum = (c: readonly string[], s: readonly string[]): string => {
    let total = op(`fmul ${V} ${c[0]!}, ${s[0]!}`);
    for (let k = 1; k < 4; k++) total = op(`fadd ${V} ${total}, ${op(`fmul ${V} ${c[k]!}, ${s[k]!}`)}`);
    return total;
  };
  const four = [0, 1, 2, 3];
  /** A matrix's columns, each as its lanes: one `<4 x float>`, or two `<2 x double>`. */
  const columns = (p: string): string[][] => four.map((c) => (wide ? [0, 2] : [0]).map((row) => {
    const x = op(`load <${wide ? 2 : 4} x ${ty}>, ptr ${at(p, c * 4 + row)}, align ${size}`);
    return kind === "f32" ? op(`fpext <2 x float> ${x} to ${V}`) : x;
  }));
  const storeColumn = (p: string, col: number, of: readonly string[][], s: readonly string[]): void => {
    for (let part = 0; part < of[0]!.length; part++) {
      const total = sum(of.map((c) => c[part]!), s), out = kind === "f32" ? op(`fptrunc ${V} ${total} to <2 x float>`) : total;
      B.line(`store <${wide ? 2 : 4} x ${ty}> ${out}, ptr ${at(p, col * 4 + part * 2)}, align ${size}`);
    }
  };
  if (n === null) {
    const of = columns(a.at);
    for (const col of four) storeColumn(d.at, col, of, four.map((k) => splat(b.at, col * 4 + k)));
    B.br(done);
  } else {
    const left = kind === "batchLeft", of = left ? columns(a.at) : [];
    const splats = left ? [] : four.map((col) => four.map((k) => splat(b.at, col * 4 + k)));
    const head = B.newLabel("mat4.next"), body = B.newLabel("mat4.each"), next = B.tmp();
    B.br(head);
    B.startBlock(head);
    const i = op(`phi i64 [ 0, %${fast} ], [ ${next}, %${body} ]`);
    B.condBr(op(`icmp slt i64 ${i}, ${n.at}`), body, done);
    B.startBlock(body);
    const offset = op(`shl i64 ${i}, 4`), to = op(`getelementptr float, ptr ${d.at}, i64 ${offset}`);
    const from = op(`getelementptr float, ptr ${left ? b.at : a.at}, i64 ${offset}`), each = left ? of : columns(from);
    for (const col of four) storeColumn(to, col, each, left ? four.map((k) => splat(from, col * 4 + k)) : splats[col]!);
    B.line(`${next} = add i64 ${i}, 1`);
    B.br(head);
  }
  B.startBlock(done);
  return { name: ok, type: BOOL };
}
