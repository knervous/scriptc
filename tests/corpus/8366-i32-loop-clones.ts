// Integer loops a backend may copy with int32 counters under an entry test (WasmGC: loop-i32.ts): a byte-stream
// decoder whose cursor advances by a varying amount under one comparison per pass, strided pixel writes, table
// lookups masked to the table's size, sieves with a step read from an outer counter, and countdowns. Inputs cover
// cursors and bounds near 2^30 and 2^31, -0, NaN, fractional and negative values, and streams and outputs shorter
// than the loop's bound, where reads are undefined and writes are dropped.
const show = (v: number): string => (Object.is(v, -0) ? "-0" : String(v));

function unpack(src: Uint8Array, limit: number, dst: Uint8Array): string {
  const tbl = new Uint8Array(64);
  let at = 0, o = 0, v = 0;
  while (at < limit) {
    const op = src[at++]!;
    if (op >= 0xf0) { v = src[at++]!; at += op & 3; }
    else if ((op & 0xc0) === 0) v = tbl[op]!;
    else v = (v + (op & 15)) & 255;
    tbl[(v * 7) & 63] = v;
    dst[o++] = v;
  }
  let sum = 0;
  for (let k = 0; k < dst.length; k++) sum = (sum * 33 + dst[k]!) >>> 0;
  return `${show(at)} ${o} ${sum}`;
}

function rgba(out: Uint8Array, count: number, start: number): number {
  let i = start;
  for (; i < count; i += 4) { out[i] = i & 255; out[i + 1] = 1; out[i + 2] = 2; out[i + 3] = (i >> 2) & 255; }
  let h = 7;
  for (let k = 0; k < out.length; k++) h = Math.imul(h ^ out[k]!, 16777619);
  return h ^ i;
}

function sieve(n: number): string {
  const comp = new Uint8Array(Math.max(0, Math.min(n, 5000)));
  let found = 0, last = 0;
  for (let p = 2; p * p < n && p < comp.length; p++) {
    if (comp[p]) continue;
    for (let q = p * p; q < n; q += p) comp[q] = 1;
  }
  for (let k = 2; k < comp.length; k++) if (!comp[k]) { found++; last = k; }
  return `${found} ${last}`;
}

function countdown(from: number, by: number): string {
  let i = from, s = 0, steps = 0;
  while (i > 0 && steps < 50) { i -= by; s = (s + i) | 0; steps++; }
  return `${show(i)} ${s} ${steps}`;
}

function window16(b: Uint8Array, len: number): string {
  let i = 0, acc = 0;
  for (; i + 16 <= len; i += 16) acc = (acc + b[i]! + b[i + 7]! * 3 + b[i + 15]! * 5) | 0;
  for (; i < len; i++) acc = (acc * 3 + b[i]!) | 0;
  return `${show(i)} ${acc}`;
}

const src = new Uint8Array(96);
for (let k = 0; k < src.length; k++) src[k] = (k * 73 + 29) & 255;
src[10] = 0xf3; src[40] = 0xf1; src[93] = 0xf2; src[95] = 0xf0;
for (const limit of [0, 20, 96, 100, 95.5, -1, NaN, 2 ** 30, 2 ** 31]) {
  const capped = limit > 200 ? 200 : limit;
  console.log("unpack", show(limit), unpack(src, capped, new Uint8Array(60)));
}
for (const [len, count, start] of [[32, 32, 0], [32, 29, 0], [30, 32, 0], [32, 32, 2], [32, 32, -3], [32, 16.5, 0], [36, 33, 1], [32, NaN, 0], [32, 32, -0]])
  console.log("rgba", len, show(count!), show(start!), rgba(new Uint8Array(len!), count!, start!));
for (const n of [10, 100, 4999, 5000, 7000, 1.5, -4, NaN]) console.log("sieve", show(n), sieve(n));
for (const [f, b] of [[20, 3], [20, 0.5], [2 ** 30, 2 ** 29], [2 ** 31 - 1, 2 ** 30], [5, -1], [-0, 1], [7, NaN], [3.5, 1]])
  console.log("countdown", show(f!), show(b!), countdown(f!, b!));
const bytes = new Uint8Array(70);
for (let k = 0; k < bytes.length; k++) bytes[k] = (k * 11) & 255;
for (const len of [70, 64, 63, 80, 15, 0, 16.5, -2]) console.log("window16", show(len), window16(bytes, len));
