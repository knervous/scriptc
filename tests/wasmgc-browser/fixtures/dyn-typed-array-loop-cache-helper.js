// Untyped loops over typed arrays whose receiver, storage or kind can change inside the loop
// (dyn-typed-array-loop-cache.ts): every element read and write must see the array the variable holds at that moment.
var F32 = Float32Array, F64 = Float64Array;
const show = (x) => (Object.is(x, -0) ? "-0" : String(x));
export function reassigned(a, b, n) {
  let r = a, out = [];
  for (let i = 0; i < n; i++) {
    out.push(r[i] - 0.5);
    r[i] = i * 1.5;
    if (i === 2) r = b;
    if (i === 4) r = globalThis.auditFloats();
  }
  return out.map(show).join(",") + " | " + Array.from(a, show).join(",") + " | " + Array.from(b, show).join(",");
}
export function aliasing(a) {
  const lo = a.subarray(0, 6), hi = a.subarray(2, 8);
  for (let i = 0; i < 6; i++) { lo[i] = hi[i] + 1; hi[i] = lo[i] * 2; }
  return Array.from(a, show).join(",");
}
export function sometimesPlain(list, n) {
  let s = "";
  for (let k = 0; k < list.length; k++) {
    const r = list[k];
    for (let i = 0; i < n; i++) r[i] = r[i] + k + 0.25;
    s += Array.from(r, show).join(",") + ";";
  }
  return s;
}
export function growing(a) {
  const keep = [];
  for (let i = 0; i < a.length; i++) {
    a[i] = a[i] + i;
    for (let j = 0; j < 4; j++) keep.push(new F64(1 << 16));
    a[i] = a[i] * 2;
  }
  return Array.from(a, show).join(",") + " " + keep.length;
}
export function kinds(a, b) {
  const arrs = [a, b, a, b];
  let s = 0;
  for (let k = 0; k < arrs.length; k++) { const r = arrs[k]; for (let i = 0; i < 3; i++) { r[i] = r[i] + 1.1; s += r[i]; } }
  return show(s) + " " + Array.from(a, show).join(",") + " " + Array.from(b, show).join(",");
}
export function detachPage() {
  const page = globalThis.auditFloats(), out = [];
  let buf = page.buffer;
  for (let i = 0; i < 2; i++) { out.push(page[i] + 1); if (i === 0) buf = buf.transfer(); page[i] = 9; }
  return out.map(show).join(",") + " " + page.length + " " + new F32(buf).join(",");
}
