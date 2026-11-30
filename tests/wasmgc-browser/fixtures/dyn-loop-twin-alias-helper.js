// Untyped: a loop whose output overlaps its input two elements ahead (two views of one buffer): each iteration reads
// what an earlier one wrote, as the loop is written.
function shift(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i] + 1; }
export function probe() {
  const buf = new ArrayBuffer(64);
  const a = new Float32Array(buf, 0, 12), b = new Float32Array(buf, 8, 12);
  for (let i = 0; i < 12; i++) a[i] = i * 10;
  shift(a, b, 10);
  const back = new Float32Array(buf, 0, 16);
  const c = new Float32Array(buf, 0, 12), d = new Float32Array(buf, 8, 12);
  shift(d, c, 10);
  return ["ahead " + Array.from(back).join(","), "behind " + Array.from(new Float32Array(buf, 0, 16)).join(",")];
}
