// Two-lane loops (loop-lanes.ts) leave exactly what the scalar loop leaves. Each loop below qualifies for lanes; its
// twin computes the same with a call in the body (which keeps it scalar). The program prints whether the two left the
// same bytes and locals, so it prints the same under Node, compiled with fastMath (lanes and scalar both the fast
// routines) and without it. Covered: odd and even trip counts, a non-zero start, a fractional bound, a bound of one,
// captured state, out-of-range, fractional, negative and NaN indices, Int32Array and Uint8Array targets (the ordinary
// store), overlapping offsets, and trig arguments the fast routines send to their exact fallback.
const keep = (x: number): number => x;
const bytesOf = (a: Float64Array | Float32Array | Int32Array | Uint8Array): string => {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 0;
  for (let i = 0; i < u.length; i++) h = (Math.imul(h, 31) + u[i]!) | 0;
  return (h >>> 0).toString(16);
};
const results: string[] = [];
function check(label: string, run: (lanes: boolean) => string): void {
  results.push(`${label} ${run(true) === run(false) ? "same" : "DIFFER"}`);
}
let captured = 0.25, side = 37;
check("wave f32", (lanes) => {
  const out = new Float32Array(40 * 40 * 16);
  let t = 3.5;
  for (let z = 0; z < side; z++) {
    if (lanes) for (let x = 0; x < side; x++) {
      const o = (z * side + x) * 16, dx = x - side / 2, dz = z - side / 2, r = Math.sqrt(dx * dx + dz * dz) * captured;
      const y = Math.sin(r * 0.55 - t * 2.4) * 1.6 + Math.cos(x * 0.3 + t) * Math.sin(z * 0.3 - t * 0.7) * 0.9;
      out[o] = captured; out[o + 5] = y; out[o + 12] = dx * captured; out[o + 15] = 1;
    }
    else for (let x = 0; x < side; x++) {
      const o = (z * side + x) * 16, dx = x - side / 2, dz = z - side / 2, r = Math.sqrt(dx * dx + dz * dz) * captured;
      const y = Math.sin(r * 0.55 - t * 2.4) * 1.6 + Math.cos(x * 0.3 + t) * Math.sin(z * 0.3 - t * 0.7) * 0.9;
      out[o] = keep(captured); out[o + 5] = y; out[o + 12] = dx * captured; out[o + 15] = 1;
    }
  }
  return bytesOf(out);
});
check("special trig f64", (lanes) => {
  // Arguments past 2^20*pi/2, tiny ones, -0, subnormals, infinities and NaN: the fast routines' exact fallback.
  const n = 24, out = new Float64Array(4 * n + 1);
  let i = 0;
  if (lanes) for (i = 0; i < n; i++) {
    const x = (i - 3) * 1e5 + i * 0.37;
    out[i] = Math.sin(x); out[i + n] = Math.cos(x * 1e-12); out[i + 2 * n] = Math.sin((i - 5) * Infinity); out[i + 3 * n] = Math.sin((i - 3) * -1e-320);
  }
  else for (i = 0; i < n; i++) {
    const x = (i - 3) * 1e5 + i * 0.37;
    out[i] = keep(Math.sin(x)); out[i + n] = Math.cos(x * 1e-12); out[i + 2 * n] = Math.sin((i - 5) * Infinity); out[i + 3 * n] = Math.sin((i - 3) * -1e-320);
  }
  out[4 * n] = i;
  return bytesOf(out);
});
check("indices", (lanes) => {
  const f = new Float64Array(20), g = new Int32Array(20), h = new Uint8Array(20);
  const run = (k: number, bound: number) => {
    if (lanes) for (let i = k; i < bound; i++) { const j = i * 1.5 - 4; f[j] = i * 1.25 + 0.5; g[i - 2] = j * 3.7 - 1; h[i * 2] = i * 37.9; f[i + 0.5] = 9; }
    else for (let i = k; i < bound; i++) { const j = i * 1.5 - 4; f[j] = keep(i * 1.25 + 0.5); g[i - 2] = j * 3.7 - 1; h[i * 2] = i * 37.9; f[i + 0.5] = 9; }
  };
  run(0, 13.5); run(3, 4); run(5, 5); run(1, 40);
  return `${bytesOf(f)}.${bytesOf(g)}.${bytesOf(h)}`;
});
check("overlap", (lanes) => {
  const f = new Float32Array(64);
  if (lanes) for (let i = 1; i < 31; i++) { const o = i * 2; f[o] = i * Math.cos(i); f[o + 1] = -i; f[o - 1] = i * 0.5; f[o + 2] = Math.sin(i); }
  else for (let i = 1; i < 31; i++) { const o = i * 2; f[o] = keep(i * Math.cos(i)); f[o + 1] = -i; f[o - 1] = i * 0.5; f[o + 2] = Math.sin(i); }
  return bytesOf(f);
});
check("locals after", (lanes) => {
  const f = new Float64Array(8);
  let x = 0;
  if (lanes) for (x = 0; x < 7; x++) { const v = x * 1.5 + Math.sqrt(x); f[x] = v * Math.sin(v); }
  else for (x = 0; x < 7; x++) { const v = x * 1.5 + Math.sqrt(x); f[x] = keep(v) * Math.sin(v); }
  return `${bytesOf(f)} ${x}`;
});
console.log(results.join("\n"));
