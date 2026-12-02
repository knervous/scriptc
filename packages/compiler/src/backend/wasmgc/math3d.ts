/* The math3d library's typed 4×4 products (packages/intrinsics/math3d.ts, `mulF32` and `mulF64`, and fastMath's
 * `mulF32Lanes`) as straight-line code: one range test per operand for its 16 elements (an exact non-negative integer offset, all in bounds),
 * then loads and stores at constant offsets from the three addresses. A product whose operands are not all in range
 * stores nothing and answers false, and the library runs its scalar product instead: the range tests are the only
 * dispatch a call pays (the library's own bodies test each offset and then check every vector access again). Each call
 * keeps the bodies' order, which is the scalar product's:
 * - all of `a` is loaded first;
 * - each column of `b` is loaded just before that column of `dst` is stored;
 * - each lane sums ((c0·b0 + c1·b1) + c2·b2) + c3·b3 with unfused IEEE operations;
 * - f32 elements are promoted exactly, and each store rounds once (demote).
 * So `dst` may overlap `a` or `b` anywhere, and the result is the scalar JavaScript's bits. `mulF32Lanes` (fastMath,
 * not exact) keeps the same order in four f32 lanes per column: each column of `a` is one load, each element of a
 * column of `b` one splat load, and every product and sum rounds to f32, as the library body computes. A call whose
 * arguments are not the typed arrays the member declares keeps the member's body. */
import binaryen from "binaryen";
import type { IrExpr, IrIntrinsicModule } from "../../ir/ir.js";
import { intrinsicMemberName, isIntrinsicMember } from "../../ir/intrinsic-libraries.js";

export interface Math3dContext {
  m: binaryen.Module;
  temp(type: number): number;
  /** `count` elements at `index` of a typed array, without a trap: evaluate once (`set`), then whether they are in
   * range (`ok`) and their byte address (`addr`). */
  vectorRange(recv: IrExpr, index: IrExpr, count: number): { set: number; ok: () => number; addr: () => number };
  /** A run of blocks at `index` of a typed array, without a trap: evaluate once (`set`), then whether `count` blocks of
   * `per` elements are in range (`ok`) and the run's byte address (`addr`). */
  vectorRun(recv: IrExpr, index: IrExpr): { set: number; ok: (count: () => number, per: number) => number; addr: () => number };
  /** An index as an i32: the number if it is an exact non-negative integer below 2^31, else -1. */
  indexOf(e: IrExpr): number;
}

type Kind = "f32" | "f64" | "f32x4" | "batchLeft" | "batchRight";
const MEMBERS: Readonly<Record<string, Kind>> = { mulF32: "f32", mulF64: "f64", mulF32Lanes: "f32x4", batchLeftLanes: "batchLeft", batchRightLanes: "batchRight" };

export function math3dLowering(lib: IrIntrinsicModule, ctx: Math3dContext) {
  const { m } = ctx;
  const i32 = binaryen.i32, v128 = binaryen.v128;
  let labels = 0;
  const member = (callee: string): Kind | null => {
    if (!isIntrinsicMember(lib, callee)) return null;
    return MEMBERS[intrinsicMemberName(lib, callee)] ?? null;
  };
  const storage = (e: IrExpr): string | null => (e.type.kind === "bytes" ? (e.type as { elem?: string }).elem ?? null : null);
  /** Whether the call lowers: a typed product whose three storage arguments are the element kind it names. */
  const lowers = (callee: string, args: readonly IrExpr[]): boolean => {
    const kind = member(callee);
    if (kind === null) return false;
    const elem = kind === "f64" ? "f64" : "f32";
    return args.length === (kind === "batchLeft" || kind === "batchRight" ? 7 : 6) && storage(args[0]!) === elem && storage(args[2]!) === elem && storage(args[4]!) === elem;
  };

  const call = (callee: string, args: readonly IrExpr[]): number => {
    if (member(callee) === "f32x4") return lanes(args);
    if (member(callee) === "batchLeft") return batchLeft(args);
    if (member(callee) === "batchRight") return batchRight(args);
    const f32 = member(callee) === "f32";
    const size = f32 ? 4 : 8;
    // Operands in argument order (dst, a, b), each evaluated once and tested for its 16 elements.
    const rd = ctx.vectorRange(args[0]!, args[1]!, 16), ra = ctx.vectorRange(args[2]!, args[3]!, 16), rb = ctx.vectorRange(args[4]!, args[5]!, 16);
    const pd = ctx.temp(i32), pa = ctx.temp(i32), pb = ctx.temp(i32);
    const at = (p: number) => m.local.get(p, i32);
    const out: number[] = [m.local.set(pd, rd.addr()), m.local.set(pa, ra.addr()), m.local.set(pb, rb.addr())];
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
    return m.block(null, [rd.set, ra.set, rb.set,
      m.if(m.i32.and(m.i32.and(rd.ok(), ra.ok()), rb.ok()), m.block(null, [...out, m.i32.const(1)], i32), m.i32.const(0))], i32);
  };
  /** mulF32Lanes: a's four columns as four f32x4 loads, then per column of b its four elements splatted, the column of
   * dst ((c0·b0 + c1·b1) + c2·b2) + c3·b3 in f32 lanes, stored before the next column of b is read. */
  const lanes = (args: readonly IrExpr[]): number => {
    const rd = ctx.vectorRange(args[0]!, args[1]!, 16), ra = ctx.vectorRange(args[2]!, args[3]!, 16), rb = ctx.vectorRange(args[4]!, args[5]!, 16);
    const pd = ctx.temp(i32), pa = ctx.temp(i32), pb = ctx.temp(i32);
    const at = (p: number) => m.local.get(p, i32);
    const out: number[] = [m.local.set(pd, rd.addr()), m.local.set(pa, ra.addr()), m.local.set(pb, rb.addr())];
    const cols = Array.from({ length: 4 }, () => ctx.temp(v128));
    for (let c = 0; c < 4; c++) out.push(m.local.set(cols[c]!, m.v128.load(c * 16, 4, at(pa))));
    const splat = Array.from({ length: 4 }, () => ctx.temp(v128));
    const a = (c: number) => m.local.get(cols[c]!, v128), b = (k: number) => m.local.get(splat[k]!, v128);
    for (let col = 0; col < 4; col++) {
      for (let k = 0; k < 4; k++) out.push(m.local.set(splat[k]!, m.v128.load32_splat((col * 4 + k) * 4, 4, at(pb))));
      const sum = m.f32x4.add(m.f32x4.add(m.f32x4.add(m.f32x4.mul(a(0), b(0)), m.f32x4.mul(a(1), b(1))),
        m.f32x4.mul(a(2), b(2))), m.f32x4.mul(a(3), b(3)));
      out.push(m.v128.store(col * 16, 4, at(pd), sum));
    }
    return m.block(null, [rd.set, ra.set, rb.set,
      m.if(m.i32.and(m.i32.and(rd.ok(), ra.ok()), rb.ok()), m.block(null, [...out, m.i32.const(1)], i32), m.i32.const(0))], i32);
  };
  /** The batches' shared setup: dst, d, a, i, b, j and count evaluated once in argument order, the shared operand
   * tested for its 16 elements and each run for `count` matrices; then `body` (given the three addresses and the count)
   * when all hold, answering 1, else 0 with nothing stored. `shared`: which of a (2) or b (4) is the one matrix. */
  const batch = (args: readonly IrExpr[], shared: 2 | 4, body: (pd: number, pa: number, pb: number, n: number) => number[]): number => {
    const run = shared === 2 ? 4 : 2;
    const rd = ctx.vectorRun(args[0]!, args[1]!);
    const rs = ctx.vectorRange(args[shared]!, args[shared + 1]!, 16);
    const rr = ctx.vectorRun(args[run]!, args[run + 1]!);
    const n = ctx.temp(i32), pd = ctx.temp(i32), pa = ctx.temp(i32), pb = ctx.temp(i32);
    const count = () => m.local.get(n, i32);
    const sets = shared === 2 ? [rd.set, rs.set, rr.set] : [rd.set, rr.set, rs.set];
    const ok = m.i32.and(m.i32.and(rd.ok(count, 16), rs.ok()), rr.ok(count, 16));
    const addrs = [m.local.set(pd, rd.addr()), m.local.set(shared === 2 ? pa : pb, rs.addr()), m.local.set(shared === 2 ? pb : pa, rr.addr())];
    return m.block(null, [...sets, m.local.set(n, ctx.indexOf(args[6]!)),
      m.if(ok, m.block(null, [...addrs, ...body(pd, pa, pb, n), m.i32.const(1)], i32), m.i32.const(0))], i32);
  };
  /** A loop over `n` matrices (counted down, so no end address that could wrap): `step` per matrix, then dst advances
   * 64 bytes and each of `moving` too. */
  const eachMatrix = (pd: number, n: number, moving: number[], step: () => number[]): number[] => {
    const out = `batch${labels++}`, top = `${out}.next`;
    const at = (p: number) => m.local.get(p, i32);
    return [m.block(out, [m.loop(top, m.block(null, [
      m.br(out, m.i32.eqz(at(n))),
      ...step(),
      ...[pd, ...moving].map((p) => m.local.set(p, m.i32.add(at(p), m.i32.const(64)))),
      m.local.set(n, m.i32.sub(at(n), m.i32.const(1))),
      m.br(top),
    ]))])];
  };
  const mulAdd = (c: (k: number) => number, s: (k: number) => number): number =>
    m.f32x4.add(m.f32x4.add(m.f32x4.add(m.f32x4.mul(c(0), s(0)), m.f32x4.mul(c(1), s(1))), m.f32x4.mul(c(2), s(2))), m.f32x4.mul(c(3), s(3)));
  /** batchLeftLanes: a's four columns loaded once; per column of each b, its four elements splatted (loaded just
   * before that column of dst is stored, so dst may be b in place), the column in f32 lanes in mulF32Lanes's order. */
  const batchLeft = (args: readonly IrExpr[]): number => batch(args, 2, (pd, pa, pb, n) => {
    const at = (p: number) => m.local.get(p, i32);
    const cols = Array.from({ length: 4 }, () => ctx.temp(v128)), splat = Array.from({ length: 4 }, () => ctx.temp(v128));
    const loads = cols.map((c, k) => m.local.set(c, m.v128.load(k * 16, 4, at(pa))));
    return [...loads, ...eachMatrix(pd, n, [pb], () => {
      const out: number[] = [];
      for (let col = 0; col < 4; col++) {
        for (let k = 0; k < 4; k++) out.push(m.local.set(splat[k]!, m.v128.load32_splat((col * 4 + k) * 4, 4, at(pb))));
        out.push(m.v128.store(col * 16, 4, at(pd), mulAdd((k) => m.local.get(cols[k]!, v128), (k) => m.local.get(splat[k]!, v128))));
      }
      return out;
    })];
  });
  /** batchRightLanes: b's sixteen elements splatted once; per matrix of a, its four columns loaded first (so dst may be
   * a in place), then the four columns of dst in f32 lanes in mulF32Lanes's order. */
  const batchRight = (args: readonly IrExpr[]): number => batch(args, 4, (pd, pa, pb, n) => {
    const at = (p: number) => m.local.get(p, i32);
    const splat = Array.from({ length: 16 }, () => ctx.temp(v128)), cols = Array.from({ length: 4 }, () => ctx.temp(v128));
    const splats = splat.map((s, k) => m.local.set(s, m.v128.load32_splat(k * 4, 4, at(pb))));
    return [...splats, ...eachMatrix(pd, n, [pa], () => [
      ...cols.map((c, k) => m.local.set(c, m.v128.load(k * 16, 4, at(pa)))),
      ...[0, 1, 2, 3].map((col) => m.v128.store(col * 16, 4, at(pd), mulAdd((k) => m.local.get(cols[k]!, v128), (k) => m.local.get(splat[col * 4 + k]!, v128)))),
    ])];
  });
  return { lowers, call };
}
