// Untyped loops over typed arrays, each a twin: a re-base into f32 records from f64 positions far from the origin, an
// int32 map, and a row copy through an inner loop. The module calls them, so discovery finds their kinds.
function rebase(out, src, ox, oy, n) {
  for (let i = 0; i < n; i++) { const b = i * 4, a = i * 2; out[b] = src[a] - ox; out[b + 1] = src[a + 1] - oy; out[b + 2] = src[a] * 1e-6 + src[a + 1] * 1e-6; out[b + 3] = 1; }
}
function scaleInts(out, src, k, n) { for (let i = 0; i < n; i++) out[i] = src[i] * k + 1; }
function halveRows(out, src, rows, width) { for (let r = 0; r < rows; r++) { for (let c = 0; c < width; c++) out[r * width + c] = src[r * width + c] * 0.5; } }
function weighted(a) { let s = 0; for (let i = 0; i < a.length; i++) s = (s + a[i] * (i + 1)) % 1000003; return s; }
export function probe() {
  const n = 1000;
  const src = new Float64Array(n * 2);
  for (let i = 0; i < src.length; i++) src[i] = 4000000 + i * 0.37;
  const out = new Float32Array(n * 4);
  rebase(out, src, 4000000, 4000001, n);
  const ints = new Int32Array(n), scaled = new Int32Array(n);
  for (let i = 0; i < n; i++) ints[i] = i * 7 - 300;
  scaleInts(scaled, ints, 3, n);
  const grid = new Float32Array(64), half = new Float32Array(64);
  for (let i = 0; i < 64; i++) grid[i] = i;
  halveRows(half, grid, 8, 8);
  return ["rebase " + weighted(out) + " " + out[5] + " " + out[3998], "ints " + weighted(scaled) + " " + scaled[999], "rows " + weighted(half) + " " + half[63]];
}
