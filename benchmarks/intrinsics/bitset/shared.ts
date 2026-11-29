// The bitset threaded program (threads=shared): one instance per thread on one shared memory, which holds the two
// sets' words, the per-chunk scan results and the counter cell (threaded.mjs lays them out). Each worker's instance
// claims chunks from a WorkCounter over the cell. The byte spans arrive as (address, length). Original code,
// Apache-2.0.
import { WorkCounter } from "../../../packages/intrinsics/atomics.ts";
import { CHUNKS, scanChunk, sieveChunk, totals } from "./split.ts";

const counter = (cells: Uint8Array): WorkCounter => new WorkCounter(new Int32Array(cells.buffer, cells.byteOffset, 1), 0, CHUNKS);
const i32 = (b: Uint8Array): Int32Array => new Int32Array(b.buffer, b.byteOffset, b.byteLength >> 2);
const f64 = (b: Uint8Array): Float64Array => new Float64Array(b.buffer, b.byteOffset, b.byteLength >> 3);

export function reset(cells: Uint8Array): void { counter(cells).reset(); }
/** Sieves chunks until none are left; returns how many this thread took. */
export function sieve(primes: Uint8Array, odd: Uint8Array, cells: Uint8Array): number {
  const p = i32(primes), o = i32(odd), c = counter(cells);
  let done = 0;
  for (let chunk = c.claim(); chunk >= 0; chunk = c.claim()) { sieveChunk(p, o, chunk); done++; }
  return done;
}
/** Scans chunks until none are left; returns how many this thread took. */
export function scan(primes: Uint8Array, odd: Uint8Array, out: Uint8Array, cells: Uint8Array): number {
  const p = i32(primes), o = i32(odd), r = f64(out), c = counter(cells);
  let done = 0;
  for (let chunk = c.claim(); chunk >= 0; chunk = c.claim()) { scanChunk(p, o, r, chunk); done++; }
  return done;
}
/** Total k of the scans (0 primes, 1 odd primes, 2 their sum). */
export function total(out: Uint8Array, k: number): number { return totals(f64(out))[k]!; }
