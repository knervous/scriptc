// The kernel library on its CPU lane: with no kernel host, every kernel run is the plain loop, in the browser profile
// as under Node. An exact kernel over typed arrays, a relaxed one over a layout view (a class over a DataView) with a
// number binding, a run of zero elements, and two runs of one kernel awaited together.
import { kernel } from "../../../packages/intrinsics/kernel.ts";

class PairView {
  readonly view: DataView;
  readonly length: number;
  constructor(bytes: Uint8Array, length: number) { this.view = new DataView(bytes.buffer, bytes.byteOffset, length * 8); this.length = length; }
  getA(i: number): number { return this.view.getFloat32(i * 8 + 0, true); }
  setA(i: number, v: number): void { this.view.setFloat32(i * 8 + 0, v, true); }
  getB(i: number): number { return this.view.getUint32(i * 8 + 4, true); }
  setB(i: number, v: number): void { this.view.setUint32(i * 8 + 4, v, true); }
}

const N = 257;
const src = new Uint32Array(N), dst = new Int32Array(N);
for (let i = 0; i < N; i++) src[i] = (Math.imul(i, 0x9e3779b1) ^ (i << 11)) >>> 0;
const pairs = new PairView(new Uint8Array(N * 8), N);
for (let i = 0; i < N; i++) { pairs.setA(i, i / 7); pairs.setB(i, src[i]!); }

const fold = kernel({ name: "fold" }, (i: number, io: { src: Uint32Array; dst: Int32Array }) => {
  const x = io.src[i] | 0;
  io.dst[i] = (x ^ (x >>> 13)) + Math.clz32(x) | 0;
});
const scale = kernel({ name: "scale", precision: "relaxed", tolerance: { ulps: 2 } }, (i: number, io: { p: PairView; k: number }) => {
  io.p.setA(i, io.p.getA(i) * io.k + 0.25);
  if (io.p.getA(i) > 20) io.p.setB(i, io.p.getB(i) >>> 1);
});

await fold.run(N, { src, dst });
await fold.run(0, { src, dst });
let h = 0;
for (let i = 0; i < N; i++) h = (Math.imul(h, 33) + dst[i]!) | 0;
console.log("fold", h, dst[0], dst[N - 1]);
await Promise.all([scale.run(N, { p: pairs, k: 1.5 }), scale.run(N, { p: pairs, k: 0.5 })]);
let s = 0, b = 0;
for (let i = 0; i < N; i++) { s += pairs.getA(i); b = (b + pairs.getB(i)) | 0; }
console.log("scale", s.toFixed(4), b, pairs.getA(N - 1));
console.log("kernel", fold.name, fold.precision, scale.precision);
