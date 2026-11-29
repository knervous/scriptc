/// <reference path="./io.d.ts" />
// Measures the kernel lane against the WasmGC CPU lane, run by run (run.mjs drives it in headless Chromium).
// Two kernels, each defined at the workgroup sizes 32, 64, 128 and 256 (one entry point per size, same body):
// - `mix`: an exact integer hash, `rounds` rounds of multiply, shift and xor per element (Uint32Array in and out);
// - `step`: the particles update of ../particles/kernel.ts over 32-byte layout records (relaxed f32).
// For every configuration (kernel, workgroup size, mode, n) the program times `reps` repetitions of a loop of runs
// sized to `budget` ms and prints one line. Modes: `copy` awaits every run, which uploads the inputs and copies the
// written binding back (phase 1); `resident` makes the bindings resident, issues the runs without awaiting them and
// ends each repetition with one read() of the written binding, so a repetition's time is its runs plus one readback.
// On the CPU lane (the page's kernel host in "cpu" mode) both modes are the plain loop.
import { kernel, resident, type Kernel } from "../../../packages/intrinsics/kernel.ts";
import { count, item, param } from "tune:io";
import { VertexView, VERTEX_STRIDE } from "../particles/vertex.gen.ts";
import { Lcg } from "../common/input.ts";

function mixBody(i: number, io: { keys: Uint32Array; out: Uint32Array; rounds: number }): void {
  let h = io.keys[i] | 0;
  for (let r = 0; r < io.rounds; r++) {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = (h ^ (h << 7) ^ r) | 0;
  }
  io.out[i] = h >>> 0;
}
function stepBody(i: number, io: { ps: VertexView }): void {
  const p = io.ps;
  const vy = Math.fround(p.getVy(i) + 0.05);
  p.setVy(i, vy); p.setX(i, p.getX(i) + p.getVx(i)); p.setY(i, p.getY(i) + vy);
  const life = Math.fround(p.getLife(i) - 1 / 60);
  p.setLife(i, life);
  if (life < 0 || p.getY(i) > 600) { p.setY(i, 0); p.setVy(i, -2 * (i % 7) / 7); p.setLife(i, 4); }
  p.setSize(i, 1 + p.getLife(i) * 0.5);
}
type MixIo = { keys: Uint32Array; out: Uint32Array; rounds: number };
type StepIo = { ps: VertexView };
const WG = [32, 64, 128, 256];
const MIX: Kernel<MixIo>[] = [
  kernel({ name: "mix_wg32", workgroupSize: 32, scalars: { rounds: "i32" } }, mixBody),
  kernel({ name: "mix_wg64", workgroupSize: 64, scalars: { rounds: "i32" } }, mixBody),
  kernel({ name: "mix_wg128", workgroupSize: 128, scalars: { rounds: "i32" } }, mixBody),
  kernel({ name: "mix_wg256", workgroupSize: 256, scalars: { rounds: "i32" } }, mixBody),
];
const STEP: Kernel<StepIo>[] = [
  kernel({ name: "step_wg32", precision: "relaxed", tolerance: { ulps: 4, abs: 0.001 }, workgroupSize: 32 }, stepBody),
  kernel({ name: "step_wg64", precision: "relaxed", tolerance: { ulps: 4, abs: 0.001 }, workgroupSize: 64 }, stepBody),
  kernel({ name: "step_wg128", precision: "relaxed", tolerance: { ulps: 4, abs: 0.001 }, workgroupSize: 128 }, stepBody),
  kernel({ name: "step_wg256", precision: "relaxed", tolerance: { ulps: 4, abs: 0.001 }, workgroupSize: 256 }, stepBody),
];

const budget = param("budget"), reps = param("reps"), rounds = param("rounds");
const hashOf = (v: Uint32Array): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < v.length; i++) h = Math.imul(h ^ v[i]!, 16777619);
  return h >>> 0;
};

/** Times one configuration: `reps` repetitions, each a loop of runs sized from a calibration to `budget` ms. */
async function measure(kind: number, wg: number, mode: number, n: number): Promise<void> {
  const rng = new Lcg(n + 17);
  let one: () => Promise<void>;
  let finish: () => Promise<void>;
  let digest: () => number;
  let release: () => Promise<void>;
  if (kind === 0) {
    const keys = new Uint32Array(n), out = new Uint32Array(n);
    for (let i = 0; i < n; i++) keys[i] = rng.next() >>> 0;
    const io: MixIo = { keys, out, rounds };
    const k = MIX[wg]!;
    const rk = mode === 1 ? resident(keys, "keys") : null, ro = mode === 1 ? resident(out, "out") : null;
    one = () => k.run(n, io);
    finish = () => (ro !== null ? ro.read() : Promise.resolve());
    digest = () => hashOf(out);
    release = async () => { if (rk !== null) await rk.release(); if (ro !== null) await ro.release(); };
  } else {
    const bytes = new Uint8Array(n * VERTEX_STRIDE);
    const ps = new VertexView(bytes, n);
    for (let i = 0; i < n; i++) {
      ps.setX(i, rng.unit() * 800); ps.setY(i, rng.unit() * 600); ps.setVx(i, rng.unit() - 0.5); ps.setVy(i, rng.unit() * -2);
      ps.setLife(i, rng.unit() * 4); ps.setRgba(i, ((rng.next() & 0xffffff00) | 0xff) >>> 0); ps.setSize(i, 1 + rng.unit() * 3);
    }
    const io: StepIo = { ps };
    const k = STEP[wg]!;
    const rp = mode === 1 ? resident(ps, "ps") : null;
    one = () => k.run(n, io);
    finish = () => (rp !== null ? rp.read() : Promise.resolve());
    digest = () => 0;
    release = async () => { if (rp !== null) await rp.release(); };
  }
  // Warm up (pipelines, buffers, the first upload), then calibrate on a batch of 4 runs.
  for (let r = 0; r < 3; r++) await one();
  await finish();
  let t = performance.now();
  for (let r = 0; r < 4; r++) { if (mode === 1) void one(); else await one(); }
  await finish();
  const per = Math.max(0.001, (performance.now() - t) / 4);
  const runs = Math.max(4, Math.min(2000, Math.round(budget / per)));
  const times: string[] = [];
  for (let rep = 0; rep < reps; rep++) {
    t = performance.now();
    for (let r = 0; r < runs; r++) { if (mode === 1) void one(); else await one(); }
    await finish();
    times.push(((performance.now() - t) / runs).toFixed(4));
  }
  // The final read() alone, after one more run: what each repetition's total holds once.
  void one();
  t = performance.now();
  await finish();
  const readMs = performance.now() - t;
  console.log("cfg", kind === 0 ? "mix" : "step", "wg", WG[wg], "mode", mode === 1 ? "resident" : "copy", "n", n, "runs", runs, "ms", times.join(","), "read", readMs.toFixed(4), "hash", digest());
  await release();
}

for (let a = 0; a < count("kinds"); a++)
  for (let b = 0; b < count("wgs"); b++)
    for (let c = 0; c < count("modes"); c++)
      for (let d = 0; d < count("ns"); d++)
        await measure(item("kinds", a), item("wgs", b), item("modes", c), item("ns", d));
console.log("done");
