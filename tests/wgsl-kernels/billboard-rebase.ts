// The billboard recipe's kernel (benchmarks/3d/recipes/lite-billboard.ts) against the library's own result. The
// library stores fround(anchor - origin), computed in f64. The kernel computes it from f32 pairs (hi, lo) of both,
// and on the GPU in f32. This program measures the difference on every lane, in f32 ulps of the expected value, for
// anchors 4,000 km out at five origins, and checks that the other 13 floats of each record are copied bit for bit.
// The f32 pairs keep about 48 of an f64 anchor's 53 bits, an absolute error of a few nanometres at 4,000 km: in ulps
// that is large only where the anchor and the origin nearly cancel. The lines print the measured bounds, so they may
// differ by lane; the harness checks the bounds.
import { InstanceRecords, rebase, type RebaseIo } from "../../benchmarks/3d/recipes/lite-billboard.ts";

const N = 50000, AT = 4_000_000;
let s = 0x2468ace;
const next = (): number => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
const anchor = new Float64Array(N * 3), data = new Float32Array(N * 16);
for (let i = 0; i < N; i++) {
  for (let c = 0; c < 3; c++) anchor[i * 3 + c] = (c === 1 ? 0 : AT) + (next() - 0.5) * 4000 + next() * 0.001;
  for (let f = 0; f < 16; f++) data[i * 16 + f] = (next() - 0.5) * 8;
}
const io: RebaseIo = { src: new InstanceRecords(data, N), hi: new Float32Array(N * 3), lo: new Float32Array(N * 3),
  dest: new InstanceRecords(new Float32Array(N * 16), N), xh: 0, xl: 0, yh: 0, yl: 0, zh: 0, zl: 0 };
for (let k = 0; k < N * 3; k++) { const h = Math.fround(anchor[k]!); io.hi[k] = h; io.lo[k] = Math.fround(anchor[k]! - h); }

const ulpOf = (x: number): number => { const a = Math.abs(x); return a < 1.1754943508222875e-38 ? 1.401298464324817e-45 : 2 ** (Math.floor(Math.log2(a)) - 23); };
const origins = [[AT, 30, AT - 120], [AT + 0.125, 1.5, AT - 0.375], [AT + 1234.5678, 17.25, AT - 987.654321], [AT - 1999.9, 0, AT + 1999.9], [AT * 0.5, 0, AT * 0.25]];
let worst = 0, worstAbs = 0, overOne = 0, exactCopies = 0, compared = 0;
for (const o of origins) {
  io.xh = Math.fround(o[0]!); io.xl = Math.fround(o[0]! - io.xh);
  io.yh = Math.fround(o[1]!); io.yl = Math.fround(o[1]! - io.yh);
  io.zh = Math.fround(o[2]!); io.zl = Math.fround(o[2]! - io.zh);
  await rebase.run(N, io);
  const v = io.dest.view;
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < 3; c++) {
      const want = Math.fround(anchor[i * 3 + c]! - o[c]!), got = v.getFloat32(i * 64 + c * 4, true);
      const ulps = Math.abs(got - want) / ulpOf(want);
      if (ulps > worst) worst = ulps;
      // The values more than 1 ulp off (where the anchor and the origin nearly cancel): their absolute error.
      if (ulps > 1 && Math.abs(got - want) > worstAbs) worstAbs = Math.abs(got - want);
      if (ulps > 1) overOne++;
      compared++;
    }
    for (let f = 3; f < 16; f++) if (v.getUint32(i * 64 + f * 4, true) === new Uint32Array(data.buffer, (i * 16 + f) * 4, 1)[0]) exactCopies++;
  }
}
console.log("re-based", compared, "max ulp", worst, "over 1 ulp", overOne, "largest of those, nm", (worstAbs * 1e9).toFixed(3));
console.log("copies exact", exactCopies === N * 13 * origins.length);
