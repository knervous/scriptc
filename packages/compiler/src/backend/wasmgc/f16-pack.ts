/* The f16 library's bulk conversions (packages/intrinsics/f16.ts `packF16` Float32Array → Uint16Array and `unpackF16`
 * Uint16Array → Float32Array) as SIMD128 loops: eight elements per step in i32x4 lanes, then the remaining elements
 * one at a time, with the same branchless binary16 conversions in both. They give the library's bits exactly:
 * - to binary16: round to nearest even from the f32 value (which a Float32Array element is exactly, so rounding from
 *   its double is the same), overflow to ±Infinity, a subnormal result rounded by one f32 addition of a magic
 *   constant, and every NaN as 0x7e00;
 * - from binary16: every pattern exactly, a NaN pattern as the canonical NaN (0x7fc00000 once stored as f32).
 * The loop runs when a guard holds: the offsets and the count are integers, every element is in range, and the two
 * arrays' bytes do not overlap. Otherwise the call runs the member's body. Only calls whose arguments are pure (a
 * local, a literal, an omitted argument) lower, so the body reads the same values again. */
import binaryen from "binaryen";
import type { IrExpr, IrIntrinsicModule } from "../../ir/ir.js";
import { intrinsicMemberName, isIntrinsicMember } from "../../ir/intrinsic-libraries.js";

export interface F16PackContext {
  m: binaryen.Module;
  temp(type: number): number;
  expr(e: IrExpr): number;
  bytesRef(): number;
  bytesBase(b: number): number;
  bytesLen(b: number): number;
  memory(): void;
}

type Call = IrExpr & { kind: "call" };
const MAGIC = ((127 - 15) + (23 - 10) + 1) << 23; // 0.5f: aligns a subnormal binary16's mantissa
const SUB_MAGIC = 113 << 23; // 2^-14

const peel = (e: IrExpr): IrExpr => (e.kind === "unionWrap" ? (e as IrExpr & { value: IrExpr }).value : e);
const omitted = (e: IrExpr) => { const v = peel(e); return v.kind === "unitLit" && (v as IrExpr & { unit: string }).unit === "undefined"; };
const pure = (e: IrExpr): boolean => { const v = peel(e); return v.kind === "varRef" || v.kind === "numLit" || omitted(e); };
const elem = (e: IrExpr): string | null => { const v = peel(e); return v.type.kind === "bytes" ? v.type.elem : null; };

export function f16PackLowering(lib: IrIntrinsicModule, ctx: F16PackContext) {
  const { m } = ctx;
  const { i32, f64, v128 } = binaryen;
  const active = new WeakSet<IrExpr>();
  const member = (e: Call): "pack" | "unpack" | null => {
    if (!isIntrinsicMember(lib, e.callee)) return null;
    const name = intrinsicMemberName(lib, e.callee).split(".")[0];
    return name === "packF16" ? "pack" : name === "unpackF16" ? "unpack" : null;
  };
  const lowers = (e: Call): boolean => {
    const kind = member(e);
    if (!kind || active.has(e) || e.args.length < 2 || e.args.length > 5 || !e.args.every(pure)) return false;
    if (e.args.slice(2).some((a) => !omitted(a) && peel(a).type.kind !== "f64")) return false;
    return kind === "pack" ? elem(e.args[0]!) === "f32" && elem(e.args[1]!) === "u16" : elem(e.args[0]!) === "u16" && elem(e.args[1]!) === "f32";
  };

  const I = (v: number) => m.i32.const(v | 0);
  const S = (v: number) => m.i32x4.splat(I(v));
  const sel = (a: number, b: number, mask: number) => m.v128.bitselect(a, b, mask);
  /** binary16 bits (in i32 lanes) of four f32 bit patterns. */
  const toHalf4 = (bits: number, t: number): number => {
    const x = () => m.local.get(t, v128);
    return m.block(null, [
      m.local.set(t, bits),
      // t := magnitude; the sign goes back in at the end (never on a NaN).
      (() => { const sign = ctx.temp(v128); return m.block(null, [
        m.local.set(sign, m.v128.and(x(), S(0x80000000))),
        m.local.set(t, m.v128.xor(x(), m.local.get(sign, v128))),
        m.local.set(t, sel(S(0x7e00), m.v128.or(sel(S(0x7c00), sel(
          m.i32x4.sub(m.f32x4.add(x(), S(MAGIC)), S(MAGIC)),
          m.i32x4.shr_u(m.i32x4.add(m.i32x4.add(x(), S(((15 - 127) << 23) + 0xfff)), m.v128.and(m.i32x4.shr_u(x(), I(13)), S(1))), I(13)),
          m.i32x4.lt_u(x(), S(0x38800000))), m.i32x4.ge_u(x(), S(0x47800000))), m.i32x4.shr_u(m.local.get(sign, v128), I(16))),
          m.i32x4.gt_u(x(), S(0x7f800000)))),
      ], binaryen.none); })(),
      x(),
    ], v128);
  };
  /** f32 bit patterns (in i32 lanes) of four binary16 patterns (zero-extended in i32 lanes). */
  const fromHalf4 = (half: number, h: number, o: number): number => {
    const H = () => m.local.get(h, v128), O = () => m.local.get(o, v128);
    const exp = () => m.v128.and(m.i32x4.shl(m.v128.and(H(), S(0x7fff)), I(13)), S(0x0f800000));
    return m.block(null, [
      m.local.set(h, half),
      m.local.set(o, m.i32x4.add(m.i32x4.shl(m.v128.and(H(), S(0x7fff)), I(13)), S((127 - 15) << 23))),
      m.local.set(o, sel(m.i32x4.add(O(), S((128 - 16) << 23)), sel(m.f32x4.sub(m.i32x4.add(O(), S(1 << 23)), S(SUB_MAGIC)), O(), m.i32x4.eq(exp(), S(0))),
        m.i32x4.eq(exp(), S(0x0f800000)))),
      m.local.set(o, m.v128.or(O(), m.i32x4.shl(m.v128.and(H(), S(0x8000)), I(16)))),
      sel(S(0x7fc00000), O(), m.v128.and(m.i32x4.eq(exp(), S(0x0f800000)), m.v128.not(m.i32x4.eq(m.v128.and(H(), S(0x3ff)), S(0))))),
    ], v128);
  };

  const call = (e: Call, body: () => number): number => {
    ctx.memory();
    const kind = member(e)!;
    const [sizeIn, sizeOut] = kind === "pack" ? [4, 2] : [2, 4];
    const src = ctx.temp(ctx.bytesRef()), dst = ctx.temp(ctx.bytesRef());
    const s0 = ctx.temp(f64), d0 = ctx.temp(f64), n = ctx.temp(f64);
    const R = (t: number) => m.local.get(t, ctx.bytesRef()), F = (t: number) => m.local.get(t, f64);
    const arg = (i: number, dflt: () => number) => (e.args[i] === undefined || omitted(e.args[i]!) ? dflt() : ctx.expr(peel(e.args[i]!)));
    const setup = [
      m.local.set(src, ctx.expr(peel(e.args[0]!))), m.local.set(dst, ctx.expr(peel(e.args[1]!))),
      m.local.set(s0, arg(2, () => m.f64.const(0))), m.local.set(d0, arg(3, () => m.f64.const(0))),
      m.local.set(n, arg(4, () => m.f64.sub(m.f64.convert_u.i32(ctx.bytesLen(R(src))), F(s0)))),
    ];
    const int = (t: number) => m.i32.and(m.f64.eq(m.f64.trunc(F(t)), F(t)), m.i32.and(m.f64.ge(F(t), m.f64.const(0)), m.f64.le(F(t), m.f64.const(2 ** 30))));
    const ok = [int(s0), int(d0), int(n),
      m.f64.le(m.f64.add(F(s0), F(n)), m.f64.convert_u.i32(ctx.bytesLen(R(src)))),
      m.f64.le(m.f64.add(F(d0), F(n)), m.f64.convert_u.i32(ctx.bytesLen(R(dst))))].reduce((a, b) => m.i32.and(a, b));
    // Byte addresses: in = src base + s0·sizeIn, out = dst base + d0·sizeOut; the ranges must not overlap.
    const pin = ctx.temp(i32), pout = ctx.temp(i32), cnt = ctx.temp(i32), k = ctx.temp(i32);
    const G = (t: number) => m.local.get(t, i32);
    const disjoint = m.i32.or(m.i32.le_u(m.i32.add(G(pin), m.i32.mul(G(cnt), I(sizeIn))), G(pout)), m.i32.le_u(m.i32.add(G(pout), m.i32.mul(G(cnt), I(sizeOut))), G(pin)));
    const t = ctx.temp(v128), h = ctx.temp(v128), o = ctx.temp(v128);
    const inAt = (lane: number) => m.i32.add(G(pin), m.i32.mul(m.i32.add(G(k), I(lane)), I(sizeIn)));
    const outAt = (lane: number) => m.i32.add(G(pout), m.i32.mul(m.i32.add(G(k), I(lane)), I(sizeOut)));
    const step = kind === "pack"
      ? m.v128.store(0, 2, outAt(0), m.i16x8.narrow_i32x4_u(toHalf4(m.v128.load(0, 4, inAt(0)), t), toHalf4(m.v128.load(0, 4, inAt(4)), t)))
      : m.block(null, [
        m.local.set(h, m.v128.load(0, 2, inAt(0))),
        m.v128.store(0, 4, outAt(0), fromHalf4(m.i32x4.extend_low_i16x8_u(m.local.get(h, v128)), t, o)),
        m.v128.store(0, 4, outAt(4), fromHalf4(m.i32x4.extend_high_i16x8_u(m.local.get(h, v128)), t, o)),
      ], binaryen.none);
    // One element: the same conversion in lane 0.
    const one = kind === "pack"
      ? m.i32.store16(0, 2, outAt(0), m.i32x4.extract_lane(toHalf4(m.i32x4.splat(m.i32.load(0, 4, inAt(0))), t), 0))
      : m.i32.store(0, 4, outAt(0), m.i32x4.extract_lane(fromHalf4(m.i32x4.splat(m.i32.load16_u(0, 2, inAt(0))), t, o), 0));
    const loopId = `$f16.pack.${k}`;
    const loops = m.block(null, [
      m.local.set(cnt, m.i32.trunc_s.f64(F(n))),
      m.local.set(pin, m.i32.add(ctx.bytesBase(R(src)), m.i32.mul(m.i32.trunc_s.f64(F(s0)), I(sizeIn)))),
      m.local.set(pout, m.i32.add(ctx.bytesBase(R(dst)), m.i32.mul(m.i32.trunc_s.f64(F(d0)), I(sizeOut)))),
      m.if(disjoint, m.block(null, [
        m.local.set(k, I(0)),
        m.block(`${loopId}.done`, [m.loop(loopId, m.block(null, [
          m.br(`${loopId}.done`, m.i32.gt_s(m.i32.add(G(k), I(8)), G(cnt))), step, m.local.set(k, m.i32.add(G(k), I(8))), m.br(loopId)]))]),
        m.block(`${loopId}.tail.done`, [m.loop(`${loopId}.tail`, m.block(null, [
          m.br(`${loopId}.tail.done`, m.i32.ge_s(G(k), G(cnt))), one, m.local.set(k, m.i32.add(G(k), I(1))), m.br(`${loopId}.tail`)]))]),
      ]), fallback()),
    ], binaryen.none);
    function fallback(): number {
      active.add(e);
      try { return body(); } finally { active.delete(e); }
    }
    return m.block(null, [...setup, m.if(ok, loops, fallback())], binaryen.none);
  };
  return { lowers, call };
}
