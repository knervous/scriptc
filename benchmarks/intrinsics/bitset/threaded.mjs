// The bitset threaded program for the threads=shared lanes (../common/threads.mjs): shared.ts, one instance per worker
// on one shared memory. One round sieves (every worker claims chunks until none are left), then REPEATS rounds scan, as
// main.ts repeats its scans (after one untimed round of each); the owner's instance adds the per-chunk results. The result line is main.ts's.
const N = 4_000_000, WORDS = (N + 31) >>> 5, CHUNKS = 50, REPEATS = 20;
// The spans start at 1 MiB, above the module's own heap.
const primes = 1 << 20, odd = primes + WORDS * 4, out = odd + WORDS * 4, cells = out + CHUNKS * 24;
const pages = Math.ceil((cells + 64) / 65536);
const span = { primes: [primes, WORDS * 4], odd: [odd, WORDS * 4], out: [out, CHUNKS * 24], cells: [cells, 4] };

export const program = "shared.ts";
export const memory = { initial: pages, maximum: pages, shared: true };
export const jsReference = { name: "js 4 workers", argv: ["workers.ts", "4"], note: "4 worker_threads over SharedArrayBuffer, the same split (split.ts)" };

export async function run(threads) {
  const m = threads.exports;
  const round = (phase, args) => { m.reset(...span.cells); return threads.all(phase, args); };
  // One untimed round of each phase first, as blur's lanes do: wasm has no on-stack replacement, so a phase called
  // once per worker would run in V8's baseline tier throughout. A second sieve leaves the same set.
  await round("sieve", [...span.primes, ...span.odd, ...span.cells]);
  await round("scan", [...span.primes, ...span.odd, ...span.out, ...span.cells]);
  const t0 = performance.now();
  await round("sieve", [...span.primes, ...span.odd, ...span.cells]);
  const t1 = performance.now();
  for (let r = 0; r < REPEATS; r++) await round("scan", [...span.primes, ...span.odd, ...span.out, ...span.cells]);
  const t2 = performance.now();
  const top = new Int32Array(threads.memory.buffer, 128, 1)[0];
  if (top > primes) throw new Error(`the module's shared heap reaches ${top}, past the spans at ${primes}`);
  const [count, both, sum] = [0, 1, 2].map((k) => m.total(...span.out, k));
  return `primes below ${N} ${count} odd primes ${both} sum ${sum}\ntime.sieve ${(t1 - t0).toFixed(1)}\ntime.scan ${(t2 - t1).toFixed(1)}\ntime ${(t2 - t0).toFixed(1)}\n`;
}
