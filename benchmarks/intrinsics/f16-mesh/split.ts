// The f16-mesh work split for threads: the same mesh as main.ts, and the pack-and-unpack round cut into CHUNKS chunks
// of consecutive values that any thread may take, so every split gives main.ts's bits. shared.ts (WasmGC, one
// instance per thread) and workers.ts (JavaScript worker_threads) both run it. Original code, Apache-2.0.
import { packF16, unpackF16 } from "../../../packages/intrinsics/f16.ts";
import { Lcg } from "../common/input.ts";

export const V = 160000, F = 8, CHUNKS = 64, ROUNDS = 4;
const SPAN = (V * F) / CHUNKS;

/** main.ts's mesh: position, normal, uv per vertex. */
export function fillMesh(mesh: Float32Array): void {
  const rng = new Lcg(21);
  for (let v = 0; v < V; v++) {
    const a = rng.unit() * 6.283185307179586, b = rng.unit() * 3.141592653589793, r = 10 + rng.unit() * 0.5;
    const nx = Math.cos(a) * Math.sin(b), ny = Math.cos(b), nz = Math.sin(a) * Math.sin(b);
    const at = v * F;
    mesh[at] = nx * r; mesh[at + 1] = ny * r; mesh[at + 2] = nz * r; mesh[at + 3] = nx; mesh[at + 4] = ny; mesh[at + 5] = nz;
    mesh[at + 6] = a / 6.283185307179586; mesh[at + 7] = b / 3.141592653589793;
  }
}

/** One chunk of a round: its values packed to binary16 and unpacked again. */
export function packChunk(mesh: Float32Array, packed: Uint16Array, back: Float32Array, chunk: number): void {
  // Views of the chunk, so the library's loops run to the views' lengths (reads the compiler proves in bounds).
  const at = chunk * SPAN, p = packed.subarray(at, at + SPAN);
  packF16(mesh.subarray(at, at + SPAN), p);
  unpackF16(p, back.subarray(at, at + SPAN));
}

/** main.ts's largest position error after the round trip. */
export function maxError(mesh: Float32Array, back: Float32Array): number {
  let err = 0;
  for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) err = Math.max(err, Math.abs(back[v * F + k]! - mesh[v * F + k]!));
  return err;
}
