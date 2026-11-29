// The particle system of main.ts with its per-frame update as a kernel (the kernel intrinsic library): the same
// body, run by `step.run`. Uncompiled and on the CPU lane it computes main.ts's bytes; the GPU lane runs the body's
// WGSL form in f32 (precision "relaxed"), reported separately with its measured error.
// Original code, Apache-2.0.
import { kernel } from "../../../packages/intrinsics/kernel.ts";
import { VertexView, VERTEX_STRIDE } from "./vertex.gen.ts";
import { Lcg, fnv1a } from "../common/input.ts";

const N = 20000, FRAMES = 120;
const rng = new Lcg(9);
const upload = new Uint8Array(N * VERTEX_STRIDE);
const ps = new VertexView(upload, N);
for (let i = 0; i < N; i++) {
  ps.setX(i, rng.unit() * 800); ps.setY(i, rng.unit() * 600); ps.setVx(i, rng.unit() - 0.5); ps.setVy(i, rng.unit() * -2); ps.setLife(i, rng.unit() * 4);
  ps.setRgba(i, ((rng.next() & 0xffffff00) | 0xff) >>> 0); ps.setSize(i, 1 + rng.unit() * 3);
}
const step = kernel({ name: "particles_step", precision: "relaxed", tolerance: { ulps: 4, abs: 0.001 } }, (i: number, io: { ps: VertexView }) => {
  const p = io.ps;
  const vy = Math.fround(p.getVy(i) + 0.05);
  p.setVy(i, vy); p.setX(i, p.getX(i) + p.getVx(i)); p.setY(i, p.getY(i) + vy);
  const life = Math.fround(p.getLife(i) - 1 / 60);
  p.setLife(i, life);
  if (life < 0 || p.getY(i) > 600) { p.setY(i, 0); p.setVy(i, -2 * (i % 7) / 7); p.setLife(i, 4); }
  p.setSize(i, 1 + p.getLife(i) * 0.5);
});
let h = 0;
const t0 = performance.now();
for (let f = 0; f < FRAMES; f++) {
  await step.run(N, { ps });
  if (f % 30 === 29) h = Math.imul(h ^ fnv1a(upload), 16777619);
}
const ms = performance.now() - t0;
console.log("vertex bytes", upload.length, "frames", FRAMES, "hash", h >>> 0);
console.log(`time ${ms.toFixed(1)}`);
