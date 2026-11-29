// Relaxed kernels (f32 arithmetic): the GPU lane computes in f32 where JavaScript computes in f64 and rounds at each
// store, so results agree within the declared tolerance, not bit for bit. A damped spring over Float32Arrays with a
// number binding, and an update over layout records (cell.gen.ts) mixing f32, u32 and i32 fields.
import { kernel } from "../../packages/intrinsics/kernel.ts";
import { CellView, CELL_STRIDE } from "./cell.gen.ts";

const N = 30000;
const x = new Float32Array(N), v = new Float32Array(N);
const cells = new CellView(new Uint8Array(N * CELL_STRIDE), N);
let s = 77;
const next = (): number => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
for (let i = 0; i < N; i++) {
  x[i] = next(); v[i] = next() - 0.5;
  cells.setTemp(i, next() * 60 - 10); cells.setTag(i, i & 0xffff); cells.setFlags(i, (i * 2654435761) >>> 0);
  cells.setCount(i, i - 100); cells.setMass(i, next());
}

const spring = kernel({ name: "spring_relaxed", precision: "relaxed", tolerance: { ulps: 16, abs: 0.00001 } },
  (i: number, io: { x: Float32Array; v: Float32Array; k: number }) => {
    const d = io.x[i] - 0.5;
    const a = -io.k * d / (1 + Math.sqrt(d * d));
    io.v[i] = Math.fround(io.v[i] * 0.98 + a * 0.016);
    io.x[i] = io.x[i] + io.v[i] * 0.016;
  });
const heat = kernel({ name: "cells_relaxed", precision: "relaxed", tolerance: { ulps: 4, abs: 0.0001 } }, (i: number, io: { cells: CellView }) => {
  const c = io.cells;
  const t = c.getTemp(i);
  c.setHeat(i, Math.max(0, t * 0.5 + 1.25));
  c.setCount(i, (c.getCount(i) + 3) | 0);
  if (t > 30) c.setFlags(i, c.getFlags(i) | 1);
  else c.setTemp(i, t + 0.1);
});

// Reciprocals of zero, a subnormal and normal values: JavaScript gives Infinity and a large f32; a WGSL compiler may
// flush the subnormal and assume finite math, so those elements are counted apart from the tolerance.
const recip = kernel({ name: "recip_relaxed", precision: "relaxed", tolerance: { ulps: 4 } }, (i: number, io: { x: Float32Array; r: Float32Array }) => {
  io.r[i] = 1 / io.x[i];
});
const rx = new Float32Array(64), rr = new Float32Array(64);
for (let i = 0; i < 64; i++) rx[i] = i === 0 ? 0 : i === 1 ? 1e-40 : i === 2 ? -0 : (i - 32) / 3;
await recip.run(64, { x: rx, r: rr });
console.log("recip", rr[0], rr[1] > 1e38, rr[2], rr[40]!.toFixed(6));
for (let step = 0; step < 20; step++) await spring.run(N, { x, v, k: 3.5 });
for (let step = 0; step < 5; step++) await heat.run(N, { cells });
let e = 0, h = 0, f = 0, c = 0;
for (let i = 0; i < N; i++) { e += x[i]! * x[i]! + v[i]! * v[i]!; h += cells.getHeat(i); f = (f + (cells.getFlags(i) & 1)) | 0; c = (c + cells.getCount(i)) | 0; }
console.log("spring energy", e.toFixed(3), "x0", x[0]!.toFixed(5));
console.log("cells heat", h.toFixed(2), "flagged", f, "count", c, "tag", cells.getTag(N - 1), "mass", cells.getMass(3).toFixed(6));
