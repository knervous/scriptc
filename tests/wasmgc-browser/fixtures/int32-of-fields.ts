// Fields, elements and results under bitwise operators: nearly always integers, and right when they are not.
const odd = [0, -0, 1, -1, 7, 1.9, -1.9, 0.5, 255.5, 2 ** 31 - 1, 2 ** 31, 2 ** 31 + 0.5, -(2 ** 31), -(2 ** 31) - 1, 2 ** 32 - 1, 2 ** 32 + 5, 2 ** 40 + 7, -(2 ** 40) - 7, 2 ** 51, 2 ** 52 + 1, 2 ** 53 + 2, 1e300, 5e-324, NaN, Infinity, -Infinity];
class Holder { at: number; constructor(at: number) { this.at = at; } next(): number { return this.at; } }
interface Rec { at: number; more?: number }
const list: number[] = [];
function field(h: Holder): string { return [h.at | 0, h.at >> 2, h.at >>> 0, h.at & 255, h.at ^ 1, h.at << 3, ~h.at, h.at >>> 31].join(); }
function sums(h: Holder, k: number): string { const n = k | 0; return [(h.at + 4) >> 2, (h.at + 1) | 0, (4 + h.at) >>> 0, (h.at - 1) & 65535, (h.at - 2147483647) >> 1, (h.at + n) >> 1, (h.at - n) >> 1, (n + h.at) & -1, (h.at + -2147483648) >>> 0, (h.at + h.at) >> 1].join(); }
function other(r: Rec, i: number): string { return [r.at | 0, r.at >> 1, list[i]! | 0, list[i]! & 15, list[i]! >> 1, new Holder(r.at).next() >> 1, (r.more ?? 3) | 0, (r.at + list[i]!) | 0].join(); }
for (const x of odd) { list.length = 0; list.push(x); const h = new Holder(x); console.log(field(h), "|", sums(h, 2147483647), "|", sums(h, -5), "|", other({ at: x }, 0), "|", other({ at: x, more: x }, 1), Object.is(h.at, x)); }

// Views over words at a byte position, as an arena's records are read.
class Arena { readonly bytes = new Uint8Array(64); readonly u32 = new Uint32Array(this.bytes.buffer); readonly f32 = new Float32Array(this.bytes.buffer); }
class View {
  arena: Arena; at: number; constructor(arena: Arena, at: number) { this.arena = arena; this.at = at; }
  get op(): number { return this.arena.u32[this.at >> 2]!; } set op(v: number) { this.arena.u32[this.at >> 2] = v; }
  get size(): number { return this.arena.u32[(this.at + 4) >> 2]!; } set size(v: number) { this.arena.u32[(this.at + 4) >> 2] = v; }
  get x(): number { return this.arena.f32[(this.at + 8) >> 2]!; } set x(v: number) { this.arena.f32[(this.at + 8) >> 2] = v; }
}
const arena = new Arena(), view = new View(arena, 0);
for (let i = 0; i < 5; i++) { view.at = i * 12; view.op = i + 10; view.size = 12; view.x = i / 2; }
let text = ""; for (let at = 0; at < 60; at += view.size) { view.at = at; text += `${view.op}:${view.size}:${view.x} `; } console.log(text);
for (const at of [64, -4, 61.5, 48.9, NaN, 2 ** 32, 2 ** 31, 2147483644]) { view.at = at; console.log(at, view.op, view.size, view.x); view.op = 1; view.x = 2.5; }
console.log(arena.u32.join());
