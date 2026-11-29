// Resident bindings on the CPU lane: with no kernel host every resident is inert, so the program behaves as one that
// never asked for residency. read() and release() settle at once, write() does nothing, buffer() is null and copyTo
// answers false, so the program's own upload path runs. Chained runs need no await, since the CPU lane has finished
// each run before `run` returns. A typed array and a layout view (a class over a DataView) as residents.
import { kernel, resident, useKernelDevice } from "../../../packages/intrinsics/kernel.ts";

class CellView {
  readonly view: DataView;
  readonly length: number;
  constructor(bytes: Uint8Array, length: number) { this.view = new DataView(bytes.buffer, bytes.byteOffset, length * 8); this.length = length; }
  getHeat(i: number): number { return this.view.getFloat32(i * 8 + 0, true); }
  setHeat(i: number, v: number): void { this.view.setFloat32(i * 8 + 0, v, true); }
  getHits(i: number): number { return this.view.getInt32(i * 8 + 4, true); }
  setHits(i: number, v: number): void { this.view.setInt32(i * 8 + 4, v, true); }
}

const N = 300;
const keys = new Uint32Array(N), out = new Uint32Array(N);
for (let i = 0; i < N; i++) keys[i] = (Math.imul(i + 1, 0x85ebca6b) ^ (i << 9)) >>> 0;
const cells = new CellView(new Uint8Array(N * 8), N);
for (let i = 0; i < N; i++) { cells.setHeat(i, i / 9); cells.setHits(i, i & 15); }

const mix = kernel({ name: "resident_mix" }, (i: number, io: { keys: Uint32Array; out: Uint32Array }) => {
  const k = io.keys[i] | 0;
  io.out[i] = (Math.imul(k ^ (k >>> 13), 0x27d4eb2d) ^ i) >>> 0;
});
const unmix = kernel({ name: "resident_unmix" }, (i: number, io: { keys: Uint32Array; out: Uint32Array }) => {
  io.keys[i] = (io.out[i] ^ (io.out[i] >>> 7)) >>> 0;
});
const cool = kernel({ name: "resident_cool", precision: "relaxed", tolerance: { ulps: 2 } }, (i: number, io: { cells: CellView }) => {
  io.cells.setHeat(i, io.cells.getHeat(i) * 0.5 + 1);
  io.cells.setHits(i, (io.cells.getHits(i) + 1) | 0);
});

await useKernelDevice(null);
const rk = resident(keys, "keys"), ro = resident(out, "out"), rc = resident(cells);
console.log("inert", rk.id, ro.id, rc.id, rc.label, rk.buffer() === null, ro.copyTo(null, 0, 0, 16));
for (let r = 0; r < 3; r++) {
  mix.run(N, { keys, out });
  unmix.run(N, { keys, out });
  cool.run(N, { cells });
}
keys[0] = 7;
rk.write();
mix.run(N, { keys, out });
await rk.read();
await ro.read();
let h = 0, heat = 0, hits = 0;
for (let i = 0; i < N; i++) { h = (Math.imul(h, 31) + out[i]! + keys[i]!) | 0; heat += cells.getHeat(i); hits = (hits + cells.getHits(i)) | 0; }
console.log("chain", h, out[0], keys[N - 1]);
console.log("cells", heat.toFixed(4), hits);
await rc.release();
await rk.release();
console.log("released", rk.buffer() === null, rc.copyTo(null, 0, 0, 8));
