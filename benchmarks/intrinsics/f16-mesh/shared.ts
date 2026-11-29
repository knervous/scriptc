// The f16-mesh threaded program (threads=shared): one instance per thread on one shared memory, which holds the mesh,
// the packed and unpacked buffers and the counter cell (threaded.mjs lays them out). Each worker's instance claims
// chunks from a WorkCounter over the cell. The byte spans arrive as (address, length). Original code, Apache-2.0.
import { WorkCounter } from "../../../packages/intrinsics/atomics.ts";
import { fnv1a } from "../common/input.ts";
import { CHUNKS, fillMesh, maxError, packChunk } from "./split.ts";

const counter = (cells: Uint8Array): WorkCounter => new WorkCounter(new Int32Array(cells.buffer, cells.byteOffset, 1), 0, CHUNKS);
const f32 = (b: Uint8Array): Float32Array => new Float32Array(b.buffer, b.byteOffset, b.byteLength >> 2);

export function fill(mesh: Uint8Array): void { fillMesh(f32(mesh)); }
export function reset(cells: Uint8Array): void { counter(cells).reset(); }
/** Packs and unpacks chunks until none are left; returns how many this thread took. */
export function work(mesh: Uint8Array, packed: Uint8Array, back: Uint8Array, cells: Uint8Array): number {
  const m = f32(mesh), p = new Uint16Array(packed.buffer, packed.byteOffset, packed.byteLength >> 1), b = f32(back), c = counter(cells);
  let done = 0;
  for (let chunk = c.claim(); chunk >= 0; chunk = c.claim()) { packChunk(m, p, b, chunk); done++; }
  return done;
}
export function error(mesh: Uint8Array, back: Uint8Array): number { return maxError(f32(mesh), f32(back)); }
export function checksum(packed: Uint8Array): number { return fnv1a(packed); }
