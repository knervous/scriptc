// Untyped loops over typed arrays (dyn-loop-twin-bounds.ts). Each loop gets a twin; its range guard fails where noted.
const show = (a) => Array.from(a, (x) => (Object.is(x, -0) ? "-0" : String(x))).join(",");
function copy(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i] + 1; }
function offset(out, src, n) { for (let i = 2; i < n; i++) out[i - 2] = src[i + 1] * 2; }
function stride(out, src, n) { for (let i = 0; i < n; i += 3) out[i] = src[i + 2] - 1; }
function high(out, src, n) { for (let i = 2147483640; i < n; i++) out[i - 2147483640] = src[i - 2147483640] * 3; }
function scaled(out, src, n) { for (let i = 0; i < n; i++) out[i] = src[i * 1073741824] + 5; }
function resized(out, v, ab, n) { for (let i = 0; i < n; i++) { out[i] = v[i]; if (i === 1) ab.resize(8); } }
const src = () => new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
export function probe() {
  const lines = [];
  let out = new Float32Array(11); copy(out, src(), 10); lines.push("in range " + show(out));
  out = new Float32Array(11); copy(out, src(), 11); lines.push("one past " + show(out));
  out = new Float32Array(8); offset(out, src(), 9); lines.push("offset in range " + show(out));
  out = new Float32Array(8); offset(out, src(), 10); lines.push("offset one past " + show(out));
  out = new Float32Array(10); stride(out, src(), 8); lines.push("stride in range " + show(out));
  out = new Float32Array(10); stride(out, src(), 10); lines.push("stride one past " + show(out));
  out = new Float32Array(10); high(out, src(), 2147483650); lines.push("past 2^31 " + show(out));
  out = new Float32Array(3); scaled(out, src(), 3); lines.push("scaled out " + show(out));
  const ab = globalThis.auditResizable(16, 32), v = new Float32Array(ab);
  v.set([1, 2, 3, 4]); out = new Float32Array(4); resized(out, v, ab, 4); lines.push("resized " + show(out) + " " + v.length);
  return lines.join("\n");
}
