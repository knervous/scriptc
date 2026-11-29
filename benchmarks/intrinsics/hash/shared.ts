// The hash threaded program (threads=shared): one instance per thread on one shared memory, which holds the corpus,
// the per-chunk CRCs and the counter cell (threaded.mjs lays them out). CRC-32 is split: each worker's instance claims
// chunks from a WorkCounter and writes each chunk's CRC, and the owner's instance joins them in order with zlib's
// combine, which gives main.ts's CRC. xxHash32 and xxHash64 cannot be split without changing the digest, so the
// owner computes them as main.ts does. The byte spans arrive as (address, length). Original code, Apache-2.0.
import { WorkCounter } from "../../../packages/intrinsics/atomics.ts";
import { textCorpus } from "../common/input.ts";
import { combineWith, crc32Range, xxh32, xxh64, zeroOperator } from "./hashes.ts";

const SIZE = 4 << 20, CHUNKS = 32, CH = SIZE / CHUNKS;
// Joins a chunk's CRC onto the CRC before it: every chunk is CH bytes.
const JOIN = zeroOperator(CH);
const counter = (cells: Uint8Array): WorkCounter => new WorkCounter(new Int32Array(cells.buffer, cells.byteOffset, 1), 0, CHUNKS);
const i32 = (b: Uint8Array): Int32Array => new Int32Array(b.buffer, b.byteOffset, b.byteLength >> 2);

export function fill(data: Uint8Array): void { data.set(textCorpus(SIZE, 1)); }
/** main.ts's xxHash32 rounds: the last digest. */
export function xxh32Rounds(data: Uint8Array): number { let a = 0; for (let r = 0; r < 8; r++) a = xxh32(data, r); return a; }
/** main.ts's xxHash64 rounds over the first 64 KiB: the last digest in hex. */
export function xxh64Rounds(data: Uint8Array): string {
  const small = data.subarray(0, 64 << 10);
  let b = 0n;
  for (let r = 0; r < 4; r++) b = xxh64(small, BigInt(r));
  return b.toString(16);
}
/** main.ts's second result line. */
export function abc(): string {
  return `xxh32 of 'abc' ${xxh32(new Uint8Array([97, 98, 99]), 0)} xxh64 of 'abc' ${xxh64(new Uint8Array([97, 98, 99]), 0n).toString(16)}`;
}
export function reset(cells: Uint8Array): void { counter(cells).reset(); }
/** CRCs chunks until none are left; returns how many this thread took. */
export function work(data: Uint8Array, out: Uint8Array, cells: Uint8Array): number {
  const o = i32(out), c = counter(cells);
  let done = 0;
  for (let chunk = c.claim(); chunk >= 0; chunk = c.claim()) { o[chunk] = crc32Range(data, chunk * CH, (chunk + 1) * CH); done++; }
  return done;
}
/** The corpus's CRC-32 from the chunks' CRCs, joined in order. */
export function combine(out: Uint8Array): number {
  const o = i32(out);
  let crc = o[0]! >>> 0;
  for (let c = 1; c < CHUNKS; c++) crc = combineWith(JOIN, crc, o[c]! >>> 0);
  return crc;
}
