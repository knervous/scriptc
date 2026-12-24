// A running position in a loop over a list, whose number of passes no test on entry bounds: an int32 while each pass keeps it one, the
// double it is in JavaScript from the pass that would not.
const show = (x: number): string => Object.is(x, -0) ? "-0" : String(x);
interface Span { at: number; size: number }
const spans: Span[] = [{ at: 0, size: 3 }, { at: 40, size: 5 }, { at: 90, size: 7 }, { at: 91, size: 0 }];
function pack(out: Int32Array, list: Span[], from: number): number { let w = from; out[w++] = list.length; for (let i = 0; i < list.length; i++) { const s = list[i]!; out[w] = s.at; out[w + 1] = s.size; out[w + 2] = i; w += 3; } return w; }
function same(out: Int32Array, list: Span[], from: number): string { let w = from + 1, equal = 0, sum = 0; for (let i = 0; i < list.length; i++) { const s = list[i]!, at = s.at | 0; if (out[w] === at) equal++; if (out[w + 1] !== (s.size | 0)) sum += 100; sum += w; w += 3; } return `${show(w)} ${equal} ${sum}`; }
const starts = [0, -0, 2, 9, 11, 14, 100, -1, -3, 0.5, NaN, Infinity, 2147483630, 2147483635, 2147483636, 2147483638, 2147483644, 2147483647, 2147483648, 4294967290, 9007199254740980];
for (const from of starts) { const out = new Int32Array(16); console.log(show(from), show(pack(out, spans, from)), out.join(), same(out, spans, from)); }
// The list grows and shrinks while the loop runs.
function growing(limit: number): string { const list = [1], out = new Uint8Array(20); let w = 0; for (let i = 0; i < list.length; i++) { out[w] = list[i]!; w += 2; if (list.length < limit) list.push(i + 2); if (i === 6) list.length = 3; } return `${w} ${out.join()}`; }
console.log(growing(5), growing(40));
// Without a counter: a while loop, with a break, a continue, a return and a position the condition moves.
function scan(xs: Uint8Array, from: number): string { let p = from, odd = 0; while (true) { const x = xs[p]; p += 1; if (x === undefined) break; if (x === 0) continue; if (x === 9) return `nine ${show(p)}`; if (x & 1) odd++; } return `end ${show(p)} ${odd}`; }
function skip(xs: Uint8Array, from: number): string { let p = from, n = 0; while (xs[p++] !== 0) { n++; if (n > 40) break; } return `${show(p)} ${n}`; }
const xs = new Uint8Array([1, 2, 0, 3, 5, 0, 9, 1]), rest = new Uint8Array([4, 4, 7]);
for (const from of starts) console.log(show(from), scan(xs, from), scan(rest, from), skip(xs, from), skip(rest, from));
// Two positions at different speeds, one read after the loop and one by a function it calls.
let calls = 0; const note = (x: number): number => { calls++; return x; };
function two(src: string[], a: Uint16Array, from: number): string { let r = from, w = 0; for (let i = 0; i < src.length; i++) { a[w++] = note(src[i]!.length); if (src[i] === "") continue; a[w++] = a[r]!; r += 5; } return `${show(r)} ${w} ${a.join()}`; }
for (const from of [0, 1, 2147483640, -5, 0.25]) console.log(two(["one", "", "three", "four"], new Uint16Array([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]), from)); console.log(calls);
// Thrown out of, and caught outside.
function thrown(list: number[]): number { let w = 2147483640; const out = new Int8Array(4); for (let i = 0; i < list.length; i++) { out[w] = list[i]!; w += 4; if (w > 2147483650) throw new Error(show(w)); } return w; }
try { console.log(thrown([1, 2])); thrown([1, 2, 3, 4]); } catch (e) { console.log((e as Error).message); }

// An integer element against an integer: past the end it is undefined, which equals no number.
const kinds = { i8: new Int8Array([-1, 1]), u8: new Uint8Array([255, 1]), i16: new Int16Array([-1, 1]), u16: new Uint16Array([65535, 1]), i32: new Int32Array([-1, 1]), u32: new Uint32Array([4294967295, 1]), c8: new Uint8ClampedArray([255, 1]) };
function hits(i: number): string {
  const n = i | 0, k = kinds, minus = (i - i - 1) | 0, all = (i - i - 1) >>> 0;
  return [k.i8[n] === minus, k.u8[n] === minus, k.i16[n] === minus, k.u16[n] === minus, k.i32[n] === minus, k.u32[n] === minus, k.c8[n] === minus, k.i8[n] === all, k.u8[n] === all, k.i32[n] === all, k.u32[n] === all,
    k.i8[n] === -1, k.u8[n] === 255, k.u16[n] === 65535, k.i32[n] === -1, k.u32[n] === 4294967295, k.u32[n] === -1, k.i32[n] !== 1, k.u8[n] !== 0, 1 === k.i32[n], n === k.i32[n], k.i32[n] === 0.5, k.i32[n] === -0].map(Number).join("");
}
console.log([0, 1, 2, -1, 5].map(hits).join(" "));
function moved(a: Int32Array, i: number): string { let n = i | 0; const r = [a[n++] === n, a[n] !== n--, a[n] === (n = 7)]; return r.join() + n; }
console.log(moved(new Int32Array([1, 1, 7]), 0), moved(new Int32Array([1, 1, 7]), 2));
