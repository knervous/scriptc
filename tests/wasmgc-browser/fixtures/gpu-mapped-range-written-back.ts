// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// WebGPU reads a mapped range when the buffer is unmapped. Compiled code fills its own copy of that range, in untyped
// and in typed code, and the copy is written back at unmap(), so the page reads every write.
import { upload, whole } from "./gpu-mapped-range-written-back-helper.js";

declare const auditMappedBuffer: (bytes: number) => any;

console.log(upload(new Uint16Array([0, 1, 2, 65535]), new Float32Array([0.5, -1, 1.25, 3])));
console.log(whole(new Float32Array([1, 2.5])));
console.log(whole(new Uint32Array([7, 4294967295])));
const b = auditMappedBuffer(8);
const range: ArrayBuffer = b.getMappedRange();
const bytes = new Uint8Array(range);
for (let i = 0; i < bytes.length; i++) bytes[i] = i * 3;
console.log("typed", b.unmap());
