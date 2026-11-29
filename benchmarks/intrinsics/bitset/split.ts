// The bitset work split for threads: main.ts's sieve and scans over word ranges. The sieve is segmented: each chunk
// sets its own range and clears the multiples of the base primes (those below the square root of N) inside it, which
// leaves exactly main.ts's set, and the scans give per-chunk counts and sums that add up to main.ts's (every sum is an
// integer below 2^53). Chunks are whole words, so no word has two writers. shared.ts (WasmGC, one instance per thread)
// and workers.ts (JavaScript worker_threads) both run it. Original code, Apache-2.0.
import { popcnt, ctz } from "../../../packages/intrinsics/int.ts";

export const N = 4_000_000, WORDS = (N + 31) >>> 5, CHUNKS = 50, REPEATS = 20;
const CW = WORDS / CHUNKS;

/** The primes p with p * p < N, by trial division. */
const BASE: number[] = [];
for (let p = 2; p * p < N; p++) {
  let prime = true;
  for (let d = 2; d * d <= p; d++) if (p % d === 0) { prime = false; break; }
  if (prime) BASE.push(p);
}

/** One chunk of the sieve, and the same chunk of the odd set. */
export function sieveChunk(primes: Int32Array, odd: Int32Array, chunk: number): void {
  const lo = chunk * CW * 32, hi = Math.min(N, (chunk + 1) * CW * 32);
  for (let i = Math.max(lo, 2); i < hi; i++) primes[i >>> 5] = primes[i >>> 5]! | (1 << (i & 31));
  for (let b = 0; b < BASE.length; b++) {
    const p = BASE[b]!;
    for (let q = Math.max(p * p, Math.ceil(lo / p) * p); q < hi; q += p) primes[q >>> 5] = primes[q >>> 5]! & ~(1 << (q & 31));
  }
  for (let i = lo + 1; i < hi; i += 2) odd[i >>> 5] = odd[i >>> 5]! | (1 << (i & 31));
}

/** One chunk of the scans: its prime count, odd-prime count and sum of primes, at out[3 * chunk ...]. */
export function scanChunk(primes: Int32Array, odd: Int32Array, out: Float64Array, chunk: number): void {
  let count = 0, both = 0, sum = 0;
  // Views of the chunk's words: a loop to the view's length has its reads proven in bounds when compiled.
  const w0 = chunk * CW, p = primes.subarray(w0, w0 + CW), o = odd.subarray(w0, w0 + CW);
  for (let i = 0; i < p.length; i++) {
    let x = p[i]!;
    count += popcnt(x);
    both += popcnt(x & o[i]!);
    while (x !== 0) { sum += ((w0 + i) << 5) + ctz(x); x &= x - 1; }
  }
  out[3 * chunk] = count; out[3 * chunk + 1] = both; out[3 * chunk + 2] = sum;
}

/** The scans' totals, in chunk order. */
export function totals(out: Float64Array): number[] {
  const t = [0, 0, 0];
  for (let c = 0; c < CHUNKS; c++) for (let k = 0; k < 3; k++) t[k] = t[k]! + out[3 * c + k]!;
  return t;
}
