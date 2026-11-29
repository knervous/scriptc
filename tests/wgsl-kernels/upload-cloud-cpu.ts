// The upload-kernel fixture on the CPU lane: upload-lib's `uploadCloud`, compiled into a build that lowered it
// (uploadKernels "lower"), against Node running the library as published. A recording device stands in for WebGPU and
// hashes every upload (FNV-1a over its bytes and offset), so every lane prints the same hashes.
import { addPoint, createCloud, movePoint, uploadCloud } from "upload-lib";

let hash = 0x811c9dc5, uploads = 0;
// Untyped, as a renderer's device is to the library.
const device: any = {
  queue: {
    writeBuffer: (_buffer: unknown, offset: number, data: any, dataOffset: number, size: number): void => {
      // The uploaded range, copied (compiled code does not view a page buffer).
      const bytes = new Uint8Array(data.slice(dataOffset, dataOffset + size));
      for (let k = 0; k < bytes.length; k++) hash = Math.imul(hash ^ bytes[k]!, 16777619);
      hash = Math.imul(hash ^ offset, 16777619);
      uploads++;
    },
  },
};

const N = 500, AT = 4_000_000;
let s = 0x1234567;
const next = (): number => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
const cloud = createCloud(N);
for (let i = 0; i < N; i++) addPoint(cloud, AT + (next() - 0.5) * 2000, (next() - 0.5) * 50, AT - (next() - 0.5) * 2000, next(), next(), next(), 1);
let ox = AT, oy = 0, oz = AT, uploaded = -1;
const buffer = {};
for (let f = 0; f < 10; f++) {
  ox += 0.375; oy -= 0.125; oz += 1.5;
  if (f % 3 === 2) movePoint(cloud, f, AT + f, f * 0.5, AT - f);
  // Every fourth frame the caller asks again (as a renderer does when its origin moved); otherwise the version decides.
  uploaded = uploadCloud(device, cloud, buffer, f % 4 === 0 ? -1 : uploaded, ox, oy, oz);
}
console.log("uploads", uploads, "version", cloud.version, "hash", hash >>> 0);
