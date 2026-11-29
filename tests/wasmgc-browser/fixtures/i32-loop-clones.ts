// Loops whose counters and positions a backend may run as int32 under a test on loop entry (WasmGC: loop-i32.ts),
// with typed-array accesses it may prove in bounds from that test. Every result must equal the double loop's: starts,
// steps and bounds at and past the int32 and entry-test limits, fractional, negative, -0, NaN and infinite entry
// values, arrays shorter than the bound (reads past the end are undefined, writes are dropped), an array reassigned or
// replaced by a call inside the loop, strided counters whose bound is not a multiple of the step, counters read after
// a break, a return or a throw, Uint32 values above 2^31, and products and remainders that leave int32.
const num = (v: number): string => (Object.is(v, -0) ? "-0" : String(v));

function stepUp(start: number, end: number, step: number): string {
  let n = 0, last = NaN, q = start;
  for (; q < end; q += step) { n++; last = q; if (n > 40) break; }
  return `${n} ${num(last)} ${num(q)}`;
}

function cursor(data: Uint8Array, start: number, end: number): string {
  let p = start, h = 0, steps = 0;
  while (p < end) {
    const b = data[p++]!;
    if (b === 255) { h = (h * 31 + data[p++]! + data[p++]!) | 0; }
    else if ((b & 0xc0) === 0) h = (h + b * 7) | 0;
    else h = (h ^ (b << 3)) | 0;
    steps++;
  }
  return `${num(p)} ${h} ${steps}`;
}

function strided(px: Uint8Array, from: number, n: number, v: number): string {
  let i = from;
  for (; i < n; i += 4) { px[i] = v; px[i + 1] = v + 1; px[i + 2] = v + 2; px[i + 3] = v + 3; }
  let s = 0;
  for (let k = 0; k < px.length; k++) s = (s * 3 + px[k]!) | 0;
  return `${num(i)} ${s}`;
}

function inclusive(px: Uint8Array, last: number): string {
  let r = 0, g = 0, run = 0;
  for (let i = 0; i <= last; i += 4) {
    const a = px[i]!, b = px[i + 1]!, c = px[i + 2]!, d = px[i + 3]!;
    if (a === r && b === g) { run++; continue; }
    r = a; g = b; run = (run + c + d) & 1023;
  }
  return `${num(r)} ${num(g)} ${run}`;
}

const table = new Int32Array(256);
for (let i = 0; i < 256; i++) table[i] = Math.imul(i, 2654435761) ^ (i << 9);
function lookups(bytes: Uint8Array, n: number): number {
  let c = -1;
  for (let i = 0; i < n; i++) c = table[(c ^ bytes[i]!) & 255]! ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function masked(index: Uint8Array, codes: Uint8Array): string {
  let r = 0, g = 0, out = "";
  for (let i = 0; i < codes.length; i++) {
    const b1 = codes[i]!;
    if ((b1 & 0xc0) === 0) { const h = b1 * 4; r = index[h]!; g = index[h + 1]!; }
    else r = (r + (b1 & 3)) & 255;
    out += `${num(r)}.${num(g)} `;
  }
  return out;
}

function hashOf(a: number, b: number): number { return (Math.imul(a, 3) + Math.imul(b, 5)) & 63; }
function maybe(a: number): number | undefined { if (a > 2) return a & 7; return undefined; }
function calls(index: Uint8Array, xs: Uint8Array): string {
  let s = 0, t = "";
  for (let i = 0; i < xs.length; i++) {
    const h = hashOf(xs[i]!, i) * 4;
    index[h] = xs[i]!; index[h + 3] = i;
    s = (s + index[h + 1]!) | 0;
    t += String(maybe(xs[i]!)) + ",";
  }
  return `${s} ${t}`;
}

let shared = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
function shrink(): number { shared = new Uint8Array(2); return 0; }
function replaced(n: number): string {
  let s = "";
  for (let i = 0; i < n; i++) { s += num(shared[i]!) + " "; if (i === 2) shrink(); }
  return s;
}
function reassigned(n: number): string {
  let a = new Uint8Array([9, 8, 7, 6, 5, 4]), s = "";
  for (let i = 0; i < n; i++) { s += num(a[i]!) + " "; if (i === 1) a = new Uint8Array(3); }
  return s;
}

function exits(a: Int32Array, stop: number): string {
  let i = 0, j = 0;
  for (; i < a.length; i++) { if (a[i] === stop) break; j += 2; }
  let k = 0;
  try { for (; k < a.length; k++) if (a[k]! > stop) throw new Error("big"); } catch { /* k as the throw left it */ }
  return `${i} ${j} ${k} ${first(a, stop)}`;
}
function first(a: Int32Array, v: number): number { for (let i = 0; i < a.length; i++) if (a[i] === v) return i * 2; return -1; }

function unsigned(u: Uint32Array): string {
  let big = 0, small = 0, x = 0;
  for (let i = 0; i < u.length; i++) { x = u[i]!; if (x > 2147483647) big++; else small++; }
  return `${big} ${small} ${num(x)}`;
}

function negZero(z: number, n: number): string {
  let out = "";
  for (let i = 0; i < n; i++) out += num(1 / z) + num(z * i) + " ";
  return out;
}

function wide(seed: number, n: number): string {
  let x = seed, y = seed, m = seed;
  for (let i = 0; i < n; i++) { x = x * 3 + 1; y = (y * 46341 * 46341) | 0; m = m % 7 - i; }
  return `${num(x)} ${num(y)} ${num(m)}`;
}

function down(n: number): string {
  let s = 0, i = n;
  while (i > 0) { i--; s = (s + i * 3) | 0; }
  return `${num(i)} ${s}`;
}

const I32 = 2 ** 31 - 1;
const bounds: [number, number, number][] = [
  [0, 10, 3], [2 ** 30 - 7, 2 ** 30, 2], [I32 - 7, I32, 2], [I32 - 1, I32 + 3, 1], [-(2 ** 31), -(2 ** 31) + 5, 2],
  [0.5, 4, 1], [-0, 3, 1], [-3, 2, 1], [0, 3, 0.5], [0, 5, -1], [0, NaN, 1], [0, Infinity, 7], [NaN, 4, 1], [5, 2, 1],
  [2 ** 30, 2 ** 30 + 4, 1], [-(2 ** 30) - 2, -(2 ** 30) + 1, 1],
];
for (const [a, b, c] of bounds) console.log("step", num(a), num(b), num(c), "->", stepUp(a, b, c));

const data = new Uint8Array(64);
for (let i = 0; i < data.length; i++) data[i] = (i * 37 + 11) & 255;
data[5] = 255; data[20] = 255; data[61] = 255; data[63] = 255;
for (const [s, e] of [[0, 60], [0, 64], [0, 70], [3, 62], [-1, 10], [0.5, 8], [62, 64], [0, NaN], [2 ** 31, 2 ** 31 + 2]]) console.log("cursor", num(s!), num(e!), cursor(data, s!, e!));

for (const [len, from, n] of [[16, 0, 16], [16, 0, 15], [16, 0, 13], [15, 0, 16], [16, 1, 16], [16, -2, 8], [16, 0.5, 8], [17, 0, 17], [16, 0, 41]])
  console.log("strided", len, num(from!), num(n!), strided(new Uint8Array(len!), from!, n!, 40));

const px = new Uint8Array(40);
for (let i = 0; i < px.length; i++) px[i] = i % 3 === 0 ? 7 : i & 5;
for (const last of [36, 32, 37, 38, 39, 40, 0, -4]) console.log("inclusive", last, inclusive(px, last));

const text = new Uint8Array(300);
for (let i = 0; i < text.length; i++) text[i] = (i * 131 + 17) & 255;
console.log("lookups", lookups(text, 300), lookups(text, 310), lookups(text, 0));

const index = new Uint8Array(256);
for (let i = 0; i < 256; i++) index[i] = (i * 5) & 255;
const codes = new Uint8Array([0, 63, 64, 65, 192, 1, 62, 255, 128, 3]);
console.log("masked", masked(index, codes));
console.log("masked short", masked(new Uint8Array(40), codes));

console.log("calls", calls(new Uint8Array(256), new Uint8Array([3, 1, 4, 1, 5, 9, 2, 6])));
console.log("calls short", calls(new Uint8Array(60), new Uint8Array([3, 1, 4, 1, 5, 9, 2, 6])));
console.log("replaced", replaced(6));
console.log("reassigned", reassigned(5));

const ints = new Int32Array([4, 8, 15, 16, 23, 42, -7, 2 ** 31 - 1]);
for (const stop of [15, 42, 99, -7]) console.log("exits", stop, exits(ints, stop));
console.log("unsigned", unsigned(new Uint32Array([1, 2 ** 31, 2 ** 32 - 1, 5, 2 ** 31 - 1])));
console.log("negZero", negZero(-0, 3), negZero(0, 2), negZero(2, 2));
for (const seed of [1, -5, 2 ** 20, 0.5, -0]) console.log("wide", num(seed), wide(seed, 30));
for (const n of [0, 5, 7, -2, 3.5, -0, 3000]) console.log("down", num(n), down(n));

// Module bindings as bounds and arrays: a loop that calls nothing keeps them; a call that rewrites one does not.
let LIMIT = 6;
let cells = new Float64Array([0.5, -0, NaN, 3, 4, 5, 6, 7]);
const half = (v: number): number => v / 2;
function viaGlobals(): string {
  let s = 0, t = 0;
  for (let i = 0; i < LIMIT; i++) { s = s + half(cells[i]!) + cells[i + 1]!; t = t * 2 + (cells[i]! === cells[i]! ? 1 : 0); }
  return `${num(s)} ${t}`;
}
function grow(): void { LIMIT = 9; cells = new Float64Array(3); }
function viaGlobalsChanged(): string {
  let s = "";
  for (let i = 0; i < LIMIT; i++) { s += num(cells[i]!) + " "; if (i === 1) grow(); }
  return s;
}
function pairs(xs: Float64Array, n: number): string {
  let hits = 0, k = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) { if (Math.sqrt(xs[i]! * xs[j]!) > 2) hits++; k = (k + j) | 0; }
  return `${hits} ${k}`;
}
function counted(a: Int32Array): string {
  let i = 0, odd = 0;
  for (; i < a.length && a[i] !== 0; i++) if (a[i]! & 1) odd++;
  return `${i} ${odd}`;
}
console.log("globals", viaGlobals());
LIMIT = 7;
console.log("globals 7", viaGlobals());
LIMIT = 8;
console.log("globals 8", viaGlobals());
LIMIT = 6;
console.log("globals changed", viaGlobalsChanged(), LIMIT);
console.log("pairs", pairs(new Float64Array([1, 4, 9, 0.25, -1, 16]), 6), pairs(new Float64Array([1, 4]), 5), pairs(new Float64Array(3), 0));
console.log("counted", counted(new Int32Array([3, 5, 2, 0, 7])), counted(new Int32Array([1, 2, 3])), counted(new Int32Array(0)));
function labelledBlock(a: Uint8Array, flags: number): string {
  let x = 1000000, p = 0;
  for (let i = 0; i < a.length; i++) {
    x = 1000000 + i;
    found: { if ((flags >> (i & 7)) & 1) break found; x = 3; }
    p = p + x * x * x;
  }
  return `${num(p)}`;
}
console.log("labelled block", labelledBlock(new Uint8Array(9), 0b10110), labelledBlock(new Uint8Array(3), 255));
