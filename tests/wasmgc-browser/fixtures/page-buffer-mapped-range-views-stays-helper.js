// The upload shape a renderer writes into a WebGPU mapped range (page-buffer-mapped-range-views-stays.ts): views of the
// page's ArrayBuffer through constructor aliases and directly, at offsets, filled by set() from compiled arrays, by
// element writes, through a subarray and a DataView, then read by the page at unmap.
var U16 = Uint16Array, F32 = Float32Array, U8 = Uint8Array;
export function upload(indices, positions) {
  const gpu = globalThis.auditMappedBuffer(32);
  const range = gpu.getMappedRange();
  new U16(range, 0, 4).set(indices);
  const f = new F32(range, 8, 4);
  for (let i = 0; i < 4; i++) f[i] = positions[i] * 2;
  new U8(range).subarray(24, 28).set([1, 2, 3, 4]);
  new DataView(range).setUint16(28, 513, true);
  const whole = new Uint8Array(range);
  whole[31] = 255;
  const before = [range.byteLength, f.length, f[1], whole[30], f.buffer === range, whole.buffer === range].join(" ");
  const read = gpu.unmap();
  return before + "\nunmapped " + read + "\nafter " + [range.byteLength, f.length, whole.length].join(" ");
}
