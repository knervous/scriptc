// An array of byte channels written per texel (a UI renderer's instrument writes its RGBE environment this way): each
// channel is its own Uint8Array, reached through the array and written by index.
export function bands(n) {
  let d = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
  for (let e = 0; e < n; e++) {
    const p = e / n;
    if (p < 1e-32) {
      for (let t of d) t[e] = 0;
      continue;
    }
    let v = Math.floor(Math.log2(p)) + 1, y = 256 / 2 ** v;
    d[0][e] = Math.min(255, Math.floor(p * 0.97 * y)), d[1][e] = Math.min(255, Math.floor(p * 0.99 * y)), d[2][e] = Math.min(255, Math.floor(p * y)), d[3][e] = v + 128;
  }
  return d.map((a) => Array.from(a).join(",")).join(" | ");
}
