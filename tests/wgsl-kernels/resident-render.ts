/// <reference path="./render.d.ts" />
// A resident binding handed to rendering: an exact kernel moves points on the device twice a frame, and the frame is
// drawn straight from the resident's vertex buffer (`buffer()`), with nothing copied to the CPU. On the CPU lane
// `buffer()` is null and the frame is drawn from the CPU copy, uploaded. Then two frames go through a vertex buffer
// the renderer owns: `copyTo` fills it on the device, and on the CPU lane (false) the CPU copy is uploaded into it.
// The program first hands the renderer's device to the kernel lane (`useKernelDevice`), which a host created with
// `device: "program"` adopts. The frame hashes must agree on every lane, and the final read() must give the CPU
// lane's points. Browser builds only (test:render is a page module, render-host.mjs).
import { kernel, resident, useKernelDevice } from "../../packages/intrinsics/kernel.ts";
import { draw, drawBytes, ownedBuffer, renderDevice, uploadInto } from "test:render";

/** 16-byte point records: x and y (i32 pixel coordinates), rgba (u32), a velocity code (u32). */
class PointView {
  readonly view: DataView;
  readonly length: number;
  constructor(bytes: Uint8Array, length: number) { this.view = new DataView(bytes.buffer, bytes.byteOffset, length * 16); this.length = length; }
  getX(i: number): number { return this.view.getInt32(i * 16 + 0, true); }
  setX(i: number, v: number): void { this.view.setInt32(i * 16 + 0, v, true); }
  getY(i: number): number { return this.view.getInt32(i * 16 + 4, true); }
  setY(i: number, v: number): void { this.view.setInt32(i * 16 + 4, v, true); }
  getRgba(i: number): number { return this.view.getUint32(i * 16 + 8, true); }
  setRgba(i: number, v: number): void { this.view.setUint32(i * 16 + 8, v, true); }
  getCode(i: number): number { return this.view.getUint32(i * 16 + 12, true); }
  setCode(i: number, v: number): void { this.view.setUint32(i * 16 + 12, v, true); }
}

const N = 3000;
const bytes = new Uint8Array(N * 16);
const pts = new PointView(bytes, N);
let s = 0x6d2b79f5;
for (let i = 0; i < N; i++) {
  s = (Math.imul(s, 1664525) + 1013904223) | 0;
  pts.setX(i, (s >>> 3) & 63); pts.setY(i, (s >>> 11) & 63);
  pts.setRgba(i, (0xff000000 | ((s >>> 8) & 0xffffff)) >>> 0); pts.setCode(i, (s >>> 20) & 63);
}

const move = kernel({ name: "points_move", scalars: { t: "i32" } }, (i: number, io: { pts: PointView; t: number }) => {
  const p = io.pts;
  const code = (p.getCode(i) ^ io.t) | 0;
  const dx = ((code & 7) - 3) | 0;
  const dy = (((code >> 3) & 7) - 3) | 0;
  p.setX(i, ((p.getX(i) + dx) | 0) & 63);
  p.setY(i, ((p.getY(i) + dy) | 0) & 63);
});

await useKernelDevice(await renderDevice());
const res = resident(pts, "points");
for (let f = 0; f < 4; f++) {
  move.run(N, { pts, t: f });
  move.run(N, { pts, t: f * 7 + 3 });
  const vb = res.buffer();
  const h = vb !== null ? await draw(vb, N) : await drawBytes(bytes, N);
  console.log("frame", f, h);
}
const owned = ownedBuffer(N * 16);
for (let f = 4; f < 6; f++) {
  move.run(N, { pts, t: f });
  if (!res.copyTo(owned, 0, 0, N * 16)) uploadInto(owned, bytes);
  console.log("frame", f, await draw(owned, N));
}
await res.read();
let sum = 0;
for (let i = 0; i < N; i++) sum = (Math.imul(sum, 31) + pts.getX(i) * 64 + pts.getY(i)) | 0;
console.log("points", sum, pts.getX(0), pts.getY(N - 1));
