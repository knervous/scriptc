// The particles update as a per-particle function, for the threaded lanes: `step(i, io)` is main.ts's loop body for
// particle i, with its bindings in one record (`io.ps`, the vertex records). It reads and writes only record i, so any
// set of threads may run any particles in any order, and a particle's frames depend only on its own earlier frames.
// That is the shape of a scriptw/kernel body ((i, io) over layout views, disjoint writes), so the same function can
// drive a GPU lane later. shared.ts (WasmGC, one instance per thread) and workers.ts (JavaScript worker_threads) run
// it over chunks of particles, a stretch of frames at a time. Original code, Apache-2.0.
import { VertexView } from "./vertex.gen.ts";
import { Lcg } from "../common/input.ts";

export const N = 20000, FRAMES = 120, HASH_EVERY = 30, CHUNKS = 40;
const SPAN = N / CHUNKS;

export interface Bindings { ps: VertexView }

/** One frame of particle i: main.ts's loop body. */
export function step(i: number, io: Bindings): void {
  const ps = io.ps;
  const vy = Math.fround(ps.getVy(i) + 0.05);
  ps.setVy(i, vy); ps.setX(i, ps.getX(i) + ps.getVx(i)); ps.setY(i, ps.getY(i) + vy);
  const life = Math.fround(ps.getLife(i) - 1 / 60);
  ps.setLife(i, life);
  if (life < 0 || ps.getY(i) > 600) { ps.setY(i, 0); ps.setVy(i, -2 * (i % 7) / 7); ps.setLife(i, 4); }
  ps.setSize(i, 1 + ps.getLife(i) * 0.5);
}

/** `frames` frames of one chunk's particles. */
export function stepChunk(io: Bindings, chunk: number, frames: number): void {
  const lo = chunk * SPAN, hi = lo + SPAN;
  for (let f = 0; f < frames; f++) for (let i = lo; i < hi; i++) step(i, io);
}

/** main.ts's starting particles. */
export function fillParticles(ps: VertexView): void {
  const rng = new Lcg(9);
  for (let i = 0; i < N; i++) {
    ps.setX(i, rng.unit() * 800); ps.setY(i, rng.unit() * 600); ps.setVx(i, rng.unit() - 0.5); ps.setVy(i, rng.unit() * -2); ps.setLife(i, rng.unit() * 4);
    ps.setRgba(i, ((rng.next() & 0xffffff00) | 0xff) >>> 0); ps.setSize(i, 1 + rng.unit() * 3);
  }
}
