// A threads=shared fixture over the shared memory: the owner fills a byte buffer, every worker claims chunks from a
// shared counter and adds its counts into shared bins with Atomics.add, and the owner prints the bins. Byte arrays
// cross as (address, length) spans of the shared memory; under Node they are views of one SharedArrayBuffer.
import { WorkCounter } from "../../packages/intrinsics/atomics.ts";

export const CHUNKS = 48;

const counter = (cells: Uint8Array): WorkCounter => new WorkCounter(new Int32Array(cells.buffer, cells.byteOffset, 1), 0, CHUNKS);

export function fill(data: Uint8Array): void {
  let x = 2463534242;
  for (let i = 0; i < data.length; i++) {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    data[i] = (x >>> 24) & 15;
  }
}

export function reset(bins: Uint8Array, cells: Uint8Array): void {
  bins.fill(0);
  counter(cells).reset();
}

/** Claims chunks until none are left; returns how many this thread counted. */
export function count(data: Uint8Array, bins: Uint8Array, cells: Uint8Array): number {
  const shared = new Int32Array(bins.buffer, bins.byteOffset, 16);
  const work = counter(cells);
  const size = Math.ceil(data.length / CHUNKS);
  // An ordinary array, not a typed one: a typed array would take space in the shared memory's heap.
  const local: number[] = [];
  let done = 0;
  for (let chunk = work.claim(); chunk >= 0; chunk = work.claim()) {
    for (let b = 0; b < 16; b++) local[b] = 0;
    const end = Math.min(data.length, (chunk + 1) * size);
    for (let i = chunk * size; i < end; i++) local[data[i]!]!++;
    for (let b = 0; b < 16; b++) Atomics.add(shared, b, local[b]!);
    done++;
  }
  return done;
}

export function report(bins: Uint8Array): void {
  const view = new Int32Array(bins.buffer, bins.byteOffset, 16);
  let total = 0;
  const parts: string[] = [];
  for (let b = 0; b < 16; b++) { parts.push(`${b}:${view[b]}`); total += view[b]!; }
  console.log("bins", parts.join(" "));
  console.log("total", total);
}
