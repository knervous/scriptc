// The upload shape of an untyped renderer (gpu-mapped-range-written-back.ts): a mapped range filled through the array's
// own constructor, a constructor alias, element writes at an offset and a DataView.
var U16 = Uint16Array;
export function upload(indices, positions) {
  const gpu = globalThis.auditMappedBuffer(32);
  const range = gpu.getMappedRange();
  new indices.constructor(range, 0, 4).set(indices);
  const f = new Float32Array(range, 8, 4);
  for (let i = 0; i < 4; i++) f[i] = positions[i] * 2;
  new U16(range)[12] = 513;
  new DataView(range).setUint16(28, 513, true);
  return "unmapped " + gpu.unmap();
}
export function whole(array) {
  const gpu = globalThis.auditMappedBuffer(array.byteLength);
  new array.constructor(gpu.getMappedRange()).set(array);
  return "whole " + gpu.unmap();
}
