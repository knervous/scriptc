// Loops over page storage that is detached mid-loop (dyn-typed-array-loop-cache-stays.ts).
var F32 = Float32Array;
const show = (x) => (Object.is(x, -0) ? "-0" : String(x));
export function unmapMidLoop() {
  const gpu = globalThis.auditMappedBuffer(16), range = gpu.getMappedRange();
  const v = new F32(range), out = [];
  let read = "";
  for (let i = 0; i < 4; i++) {
    v[i] = i + 0.5;
    out.push(show(v[i]));
    if (i === 1) read = gpu.unmap();
  }
  return out.join(",") + " | " + read + " | " + v.length;
}
export function detachPage() {
  const page = globalThis.auditFloats(), out = [];
  let buf = page.buffer;
  for (let i = 0; i < 2; i++) { out.push(show(page[i] + 1)); if (i === 0) buf = buf.transfer(); page[i] = 9; }
  return out.join(",") + " " + page.length + " " + new F32(buf).join(",");
}
export function resizeMidLoop() {
  const ab = globalThis.auditResizable(8, 16), v = new F32(ab), out = [];
  for (let i = 0; i < 4; i++) {
    v[i] = i + 1;
    out.push(v.length + ":" + show(v[i]));
    if (i === 1) ab.resize(16);
    if (i === 2) ab.resize(4);
  }
  return out.join(",") + " " + Array.from(v, show).join(",");
}
