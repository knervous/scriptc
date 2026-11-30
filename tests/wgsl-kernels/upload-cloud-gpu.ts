/// <reference path="./upload.d.ts" />
// The upload-kernel fixture on WebGPU: upload-lib's `uploadCloud`, lowered by the build (uploadKernels "lower"), uploads
// into a GPU buffer each frame as the origin moves, with a point moved every fourth frame. The program compares the
// buffer with the records JavaScript computes (fround(position - origin), 1, the colors): the positions within 2 f32
// ulps, the other floats bit for bit. Every lane (the library's loop, the GPU, verified, the program's device) prints
// the same lines.
import { addPoint, createCloud, movePoint, uploadCloud } from "upload-lib";
import { buffer, device, frame, maxUlps, mismatches, settle } from "test:upload";

const N = 3000, AT = 4_000_000;
let s = 0x2468ace;
const next = (): number => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
const cloud = createCloud(N);
const pos = new Float64Array(N * 3), col = new Float32Array(N * 4);
for (let i = 0; i < N; i++) {
  pos[i * 3] = AT + (next() - 0.5) * 2000; pos[i * 3 + 1] = (next() - 0.5) * 50; pos[i * 3 + 2] = AT - (next() - 0.5) * 2000;
  for (let c = 0; c < 3; c++) col[i * 4 + c] = Math.fround(next());
  col[i * 4 + 3] = 1;
  addPoint(cloud, pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!, col[i * 4]!, col[i * 4 + 1]!, col[i * 4 + 2]!, col[i * 4 + 3]!);
}
const dev = await device();
const buf = buffer(N * 32);
let ox = AT, oy = 0, oz = AT;
for (let f = 0; f < 12; f++) {
  ox += 0.375; oy -= 0.125; oz += 1.5;
  if (f % 4 === 3) {
    pos[f * 3] = AT + f * 3.25; pos[f * 3 + 1] = f * 0.5; pos[f * 3 + 2] = AT - f;
    movePoint(cloud, f, pos[f * 3]!, pos[f * 3 + 1]!, pos[f * 3 + 2]!);
  }
  // The origin moved: the caller asks for this version again.
  uploadCloud(dev, cloud, buf, -1, ox, oy, oz);
  await frame();
  // The first upload hands the device to the kernel host: the rest run once its kernels are ready on it, however long
  // their pipelines take to compile on a loaded machine.
  if (f === 0) await settle();
}
const expected = new Float32Array(N * 8);
const origin = [ox, oy, oz];
for (let i = 0; i < N; i++) {
  for (let c = 0; c < 3; c++) expected[i * 8 + c] = pos[i * 3 + c]! - origin[c]!;
  expected[i * 8 + 3] = 1;
  for (let c = 0; c < 4; c++) expected[i * 8 + 4 + c] = col[i * 4 + c]!;
}
console.log("records", N, "version", cloud.version);
console.log("positions within 2 ulps", (await maxUlps(buf, expected, N)) <= 2);
console.log("other floats exact", (await mismatches(buf, expected, N)) === 0);
