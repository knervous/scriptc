// Untyped loops that copy and offset elements between typed arrays (dyn-typed-array-number-copies.ts), the shape of a
// renderer's instance upload: `dest[i] = src[j] - k` and `dest[i] = src[j]`, as statements and as values.
const show = (x) => (Object.is(x, -0) ? "-0" : String(x));
export function offset(dest, src, k, n) {
  for (let i = 0; i < n; i++) dest[i] = src[i + 1] - k;
  return Array.from(dest, show).join(",");
}
export function copy(dest, src, n, from) {
  for (let i = 0; i < n; i++) dest[i] = src[from + i];
  return Array.from(dest, show).join(",");
}
export function interleave(dest, a, b, n) {
  for (let i = 0; i < n; i++) {
    const base = i * 4;
    dest[base] = a[i] - 0.5;
    dest[base + 1] = a[i] * b[i];
    for (let f = 2; f < 4; f++) dest[base + f] = b[i + f];
  }
  let s = 0, last;
  for (let i = 0; i < dest.length; i++) s += (last = dest[i] = dest[i] + 1);
  return show(s) + " " + show(last) + " " + Array.from(dest, show).join(",");
}
export function pageSource(dest) { const p = globalThis.auditFloats(); for (let i = 0; i < 3; i++) dest[i] = p[i] - 1; return Array.from(dest, show).join(","); }
export function pageSink(src) { const p = globalThis.auditFloats(); for (let i = 0; i < 3; i++) p[i] = src[i] * 2; return Array.from(p, show).join(","); }
export function plainSink(src) { const out = [0, 0, 0]; for (let i = 0; i < 4; i++) out[i] = src[i] - 1; return out.map(show).join(","); }
