// The particles threaded program (threads=shared): one instance per thread on one shared memory, which holds the vertex
// records and the counter cell (threaded.mjs lays them out). In each round every worker's instance claims chunks of
// particles from a WorkCounter and runs HASH_EVERY frames of each (step.ts); the owner hashes the records between
// rounds, where main.ts does. The byte spans arrive as (address, length). Original code, Apache-2.0.
import { WorkCounter } from "../../../packages/intrinsics/atomics.ts";
import { fnv1a } from "../common/input.ts";
import { VertexView } from "./vertex.gen.ts";
import { CHUNKS, HASH_EVERY, N, fillParticles, stepChunk } from "./step.ts";

const counter = (cells: Uint8Array): WorkCounter => new WorkCounter(new Int32Array(cells.buffer, cells.byteOffset, 1), 0, CHUNKS);

export function fill(upload: Uint8Array): void { fillParticles(new VertexView(upload, N)); }
export function reset(cells: Uint8Array): void { counter(cells).reset(); }
/** Runs HASH_EVERY frames of chunks until none are left; returns how many this thread took. */
export function frames(upload: Uint8Array, cells: Uint8Array): number {
  const io = { ps: new VertexView(upload, N) }, c = counter(cells);
  let done = 0;
  for (let chunk = c.claim(); chunk >= 0; chunk = c.claim()) { stepChunk(io, chunk, HASH_EVERY); done++; }
  return done;
}
export function hash(upload: Uint8Array): number { return fnv1a(upload); }
