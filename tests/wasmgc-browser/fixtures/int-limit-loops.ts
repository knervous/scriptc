// Counted loops whose limit is a captured `let` (or a parameter, or an expression over them) run an int32 copy behind
// a test that the limit is an integer in (0, 2^30) (ir/integer-limit-loops-wasmgc.ts). Every limit the test turns
// away (a fraction, -0, 0, a negative, NaN, Infinity, 2^30 and past it) runs the loop as written: the same output.
function make() {
  let w = 8, h = 6, phase = 0;
  const grid = new Float64Array(64 * 64), cells = new Int32Array(64 * 64);
  const fill = (): number => {
    let sum = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = y * w + x;
      grid[o] = x * 0.5 - y + phase;
      cells[o] = (x * 3 + y) & 7;
      if (cells[o] === 3) sum += grid[o]!; else sum -= 0.25;
    }
    return sum;
  };
  const inner = (): number => {
    let n = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) n += grid[y * w + x]! - grid[y * w + x - 1]!;
    return n;
  };
  const count = (): number => { let c = 0; for (let i = 0; i < w * h; i++) c++; return c; };
  return { fill, inner, count, size: (a: number, b: number) => { w = a; h = b; }, shift: (p: number) => { phase = p; } };
}
const f = make();
const show = (v: number): string => (Object.is(v, -0) ? "-0" : String(v));
for (const [a, b] of [[8, 6], [1, 1], [64, 64], [7.5, 3], [3, 2.25], [-0, 4], [0, 4], [-3, 5], [NaN, 2], [5, NaN]] as [number, number][]) {
  f.size(a, b); f.shift(a + b);
  console.log(`${show(a)}x${show(b)}: fill ${show(f.fill())} inner ${show(f.inner())} count ${f.count()}`);
}
// Limits at and past 2^30 take the original loop; a loop that exits early keeps them affordable.
let k = 0;
const big = (n: number): number => { let c = 0; for (let i = 0; i < n; i++) { c++; if (c === 5) break; } return c; };
for (const n of [2 ** 30 - 1, 2 ** 30, 2 ** 31, 2 ** 53, Infinity, 3.5]) k += big(n);
console.log(`big ${k}`);
// A parameter limit, read through the int32 copy (and a limit the loop writes, which keeps the original).
function sumTo(n: number): number { let s = 0; for (let i = 0; i < n; i++) s += i * 0.5; return s; }
function shrink(n: number): number { let s = 0; for (let i = 0; i < n; i++) { s += i; n -= 0.5; } return s; }
console.log(`params ${sumTo(100)} ${sumTo(10.5)} ${sumTo(-0)} ${shrink(20)} ${shrink(7.25)}`);
