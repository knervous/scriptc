/// <reference path="./upload.d.ts" />
// The bytes an upload of upload-lib's `uploadCloud` leaves in the GPU buffer, for comparing two lowerings of it: the
// source-level upload kernel (uploadKernels "lower") and the IR one (experimentalKernelDiscovery "lower"). The cloud
// moves as in upload-cloud-gpu.ts. The last line is a hash of the buffer: the same on every GPU lane that computes the
// re-base the same way, and the library's own on the CPU lane.
import { addPoint, createCloud, movePoint, uploadCloud } from "upload-lib";
import { buffer, device, frame, hash, maxUlps, mismatches, settle } from "test:upload";

const N = 2000, AT = 3_000_000;
let s = 0x13579bd;
const next = (): number => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
const cloud = createCloud(N);
const pos = new Float64Array(N * 3), col = new Float32Array(N * 4);
for (let i = 0; i < N; i++) {
  pos[i * 3] = AT + (next() - 0.5) * 3000; pos[i * 3 + 1] = (next() - 0.5) * 40; pos[i * 3 + 2] = AT - (next() - 0.5) * 3000;
  for (let c = 0; c < 4; c++) col[i * 4 + c] = Math.fround(next());
  addPoint(cloud, pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!, col[i * 4]!, col[i * 4 + 1]!, col[i * 4 + 2]!, col[i * 4 + 3]!);
}
const dev = await device();
const buf = buffer(N * 32);
let ox = AT - 7.25, oy = 3, oz = AT + 11.5;
for (let f = 0; f < 12; f++) {
  ox += 0.625; oy -= 0.25; oz -= 1.75;
  if (f % 3 === 2) {
    pos[f * 3] = AT + f * 1.5; pos[f * 3 + 1] = f; pos[f * 3 + 2] = AT - f * 2;
    movePoint(cloud, f, pos[f * 3]!, pos[f * 3 + 1]!, pos[f * 3 + 2]!);
  }
  uploadCloud(dev, cloud, buf, -1, ox, oy, oz);
  await frame();
  // The first upload hands the program's device to the kernel host: the rest run once its kernels are ready.
  if (f === 0) await settle();
}
const expected = new Float32Array(N * 8);
const origin = [ox, oy, oz];
for (let i = 0; i < N; i++) {
  for (let c = 0; c < 3; c++) expected[i * 8 + c] = pos[i * 3 + c]! - origin[c]!;
  expected[i * 8 + 3] = 1;
  for (let c = 0; c < 4; c++) expected[i * 8 + 4 + c] = col[i * 4 + c]!;
}
console.log("positions within 2 ulps", (await maxUlps(buf, expected, N)) <= 2);
console.log("other floats exact", (await mismatches(buf, expected, N)) === 0);
console.log("bytes", await hash(buf, N * 32));
