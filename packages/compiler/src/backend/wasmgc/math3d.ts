/* The math3d library's typed 4×4 products (packages/intrinsics/math3d.ts, `mulF32` and `mulF64`) as straight-line
 * f64x2 code: one bounds check per operand for its 16 elements, then loads and stores at constant offsets from the
 * three checked addresses. The library's own bodies, written over the simd library, compute the same thing but check
 * every vector access. Each call keeps the bodies' order, which is the scalar product's:
 * - all of `a` is loaded first;
 * - each column of `b` is loaded just before that column of `dst` is stored;
 * - each lane sums ((c0·b0 + c1·b1) + c2·b2) + c3·b3 with unfused IEEE operations;
 * - f32 elements are promoted exactly, and each store rounds once (demote).
 * So `dst` may overlap `a` or `b` anywhere, and the result is the scalar JavaScript's bits. A call whose arguments are
 * not the typed arrays the member declares keeps the member's body. */
import binaryen from "binaryen";
import type { IrExpr, IrIntrinsicModule } from "../../ir/ir.js";
import { intrinsicMemberName, isIntrinsicMember } from "../../ir/intrinsic-libraries.js";

export interface Math3dContext {
  m: binaryen.Module;
  temp(type: number): number;
  /** Bounds-checked byte address of `count` elements at `index` of a typed array. */
  vectorAddress(recv: IrExpr, index: IrExpr, count: number): number;
}

const MEMBERS: Readonly<Record<string, "f32" | "f64">> = { mulF32: "f32", mulF64: "f64" };

export function math3dLowering(lib: IrIntrinsicModule, ctx: Math3dContext) {
  const { m } = ctx;
  const i32 = binaryen.i32, v128 = binaryen.v128;
  const member = (callee: string): "f32" | "f64" | null => {
    if (!isIntrinsicMember(lib, callee)) return null;
    return MEMBERS[intrinsicMemberName(lib, callee)] ?? null;
  };
  const storage = (e: IrExpr): string | null => (e.type.kind === "bytes" ? (e.type as { elem?: string }).elem ?? null : null);
  /** Whether the call lowers: a typed product whose three storage arguments are the element kind it names. */
  const lowers = (callee: string, args: readonly IrExpr[]): boolean => {
    const kind = member(callee);
    return kind !== null && args.length === 6 && storage(args[0]!) === kind && storage(args[2]!) === kind && storage(args[4]!) === kind;
  };

  const call = (callee: string, args: readonly IrExpr[]): number => {
    const f32 = member(callee) === "f32";
    const size = f32 ? 4 : 8;
    // Operands in argument order (dst, a, b), each checked once for its 16 elements.
    const pd = ctx.temp(i32), pa = ctx.temp(i32), pb = ctx.temp(i32);
    const at = (p: number) => m.local.get(p, i32);
    const out: number[] = [
      m.local.set(pd, ctx.vectorAddress(args[0]!, args[1]!, 16)),
      m.local.set(pa, ctx.vectorAddress(args[2]!, args[3]!, 16)),
      m.local.set(pb, ctx.vectorAddress(args[4]!, args[5]!, 16)),
    ];
    // a: eight lane pairs (elements 2r, 2r+1).
    const aPair = Array.from({ length: 8 }, () => ctx.temp(v128));
    for (let r = 0; r < 8; r++) {
      const load = f32 ? m.f64x2.promote_low_f32x4(m.v128.load64_zero(r * 2 * size, 4, at(pa))) : m.v128.load(r * 2 * size, 8, at(pa));
      out.push(m.local.set(aPair[r]!, load));
    }
    const bSplat = Array.from({ length: 4 }, () => ctx.temp(v128));
    const a = (r: number) => m.local.get(aPair[r]!, v128), b = (k: number) => m.local.get(bSplat[k]!, v128);
    for (let col = 0; col < 4; col++) {
      for (let k = 0; k < 4; k++) {
        const offset = (col * 4 + k) * size;
        const splat = f32 ? m.f64x2.promote_low_f32x4(m.v128.load32_splat(offset, 4, at(pb))) : m.v128.load64_splat(offset, 8, at(pb));
        out.push(m.local.set(bSplat[k]!, splat));
      }
      for (const half of [0, 1]) {
        // Rows 2·half and 2·half + 1: a's pairs half, half + 2, half + 4, half + 6 are columns 0..3 of those rows.
        const sum = m.f64x2.add(m.f64x2.add(m.f64x2.add(m.f64x2.mul(a(half), b(0)), m.f64x2.mul(a(half + 2), b(1))),
          m.f64x2.mul(a(half + 4), b(2))), m.f64x2.mul(a(half + 6), b(3)));
        const offset = (col * 4 + half * 2) * size;
        out.push(f32 ? m.v128.store64_lane(offset, 4, 0, at(pd), m.f32x4.demote_f64x2_zero(sum)) : m.v128.store(offset, 8, at(pd), sum));
      }
    }
    return m.block(null, out, binaryen.none);
  };
  return { lowers, call };
}
