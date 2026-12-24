// `number | undefined` parameters and results travel as doubles between functions that call each other directly, undefined as
// a pattern of its own: a number, NaN, -0, an omitted argument, an explicit undefined and an element read past the end must
// all arrive as JavaScript passes them, by every way a function can be reached.
const log: string[] = [];
const say = (...parts: unknown[]): void => { log.push(parts.map((p) => (Object.is(p, -0) ? "-0" : String(p))).join(" ")); };

class Vec {
  x: number; y: number; z: number;
  constructor(x = 0, y = 0, z = 1) { this.x = x; this.y = y; this.z = z; }
  add(o: Vec): Vec { return new Vec(this.x + o.x, this.y + o.y, this.z + o.z); }
  scaled(k?: number): Vec { return k === undefined ? this : new Vec(this.x * k, this.y * k, this.z * k); }
  at(i: number): number | undefined { return i === 0 ? this.x : i === 1 ? this.y : i === 2 ? this.z : undefined; }
  toString(): string { return [this.x, this.y, this.z].map((v) => (Object.is(v, -0) ? "-0" : String(v))).join(","); }
  static of(v?: number): Vec { return new Vec(v, v, v); }
}
class Tagged extends Vec {
  readonly tag: string; readonly rest: number | undefined;
  constructor(tag: string, x?: number, rest?: number) { super(x, undefined, 9); this.tag = tag; this.rest = rest; }
  override scaled(k?: number): Vec { return super.scaled(k === undefined ? 10 : k + 1); }
  override at(i: number): number | undefined { return i > 5 ? this.rest : super.at(i); }
}
const holes: number[] = [1, , 3] as number[], floats = new Float32Array([0.5, NaN]);
say("new", new Vec(), new Vec(1), new Vec(undefined, 2), new Vec(NaN, -0, Infinity), new Vec(holes[0], holes[1], holes[7]), new Vec(floats[1], floats[2]));
say("methods", new Vec(1, 2, 3).add(new Vec(1)).scaled(2), new Vec(1, 2, 3).scaled(), Vec.of(), Vec.of(4), Vec.of(undefined));
const both: Vec[] = [new Vec(1, 2, 3), new Tagged("t", 5, -0), new Tagged("u")];
say("dispatch", both.map((v) => `${v.scaled()}|${v.scaled(3)}|${v.at(1)}|${v.at(4)}|${v.at(8)}`).join(" ; "));

// Through a class value, whose constructors the program chooses among at run time.
class Base { n: number; constructor(n?: number) { this.n = n ?? -1; } }
class Twice extends Base { constructor(n?: number) { super(n === undefined ? undefined : n * 2); } }
const make = (C: typeof Base, n?: number): number => new C(n).n;
say("class value", make(Base), make(Base, 0), make(Twice), make(Twice, 21), make(Twice, NaN), [Base, Twice].map((C) => new C(3).n).join());

// A function called directly, passed as a value, and called through untyped code.
function show(a?: number, b?: number, c = 7): string { return `${a}/${b === undefined ? "none" : b}/${c}`; }
const held: (a?: number, b?: number) => string = show, loose: any = show;
say("reach", show(), show(1), show(undefined, 2), show(1, undefined, undefined), held(3), held(undefined, NaN), loose(4, undefined, 5), loose(), [1, 2].map((v) => show(v)).join());

// Results: absent on some paths, by falling off the end, by a bare return, passed on, tested, defaulted, compared, stored.
const table = new Map<string, number>([["one", 1], ["zero", 0], ["nan", NaN]]);
function find(k: string): number | undefined { if (k === "") return; const v = table.get(k); if (v !== undefined) return v; }
function first(xs: readonly number[], f: (x: number) => boolean): number | undefined { for (const x of xs) if (f(x)) return x; return undefined; }
const pass = (k: string, or?: number): number | undefined => find(k) ?? or;
for (const k of ["one", "zero", "nan", "none", ""]) {
  const v = find(k), w = pass(k), stored: { v?: number } = { v: find(k) }, list: (number | undefined)[] = [find(k), pass(k, 5)];
  say("find", k, v, typeof v, v === undefined, find(k) === undefined, find(k) === pass(k), find(k) ?? "default", pass(k, -0), w || "falsy", `${stored.v}`, list.join("+"), v === undefined ? "" : v + 1);
}
say("first", first([3, 4, 5], (x) => x > 3), first([], () => true), first([1], (x) => x > 1), first([NaN, 2], (x) => x !== x));
find("one"); new Vec(find("none"));
let calls = 0;
const count = (v?: number): number | undefined => { calls++; return v; };
say("order", show(count(1), count(), 0 + (count(3) ?? 0)), calls, count(count(count(8))), calls);

// A parameter the body assigns, captures and changes; recursion; a default that reads another parameter.
function adjust(n?: number, step = (n ?? 10) / 2): string { const get = (): number | undefined => n; const before = get(); n = n === undefined ? step : undefined; return `${before} ${n} ${get()} ${step}`; }
function down(n: number, best?: number): number | undefined { return n < 0 ? best : down(n - 1, best === undefined || n % 4 === 1 ? n : best); }
say("body", adjust(), adjust(4), adjust(undefined, 1), adjust(-0), down(9), down(-1), down(2, 5));

// Async functions and generators beside them.
async function later(v?: number): Promise<number | undefined> { await null; return find("one") === v ? undefined : v; }
function* each(from?: number): Generator<number | undefined> { yield from; yield find("none"); yield new Vec(from).at(0); }
say("each", [...each()].join(), [...each(2)].join());
void Promise.all([later(), later(1), later(2)]).then((r) => { say("async", r.map(String).join()); console.log(log.join("\n")); });
// A conditional read, an element read and a tuple read by index: defaulted, compared, asserted.
{
  interface Flat { x: number; y: number } interface Deep { x: number; y: number; z?: number; w: number | undefined }
  const depth = (v: Flat | Deep): string => { const z = "z" in v ? v.z ?? 0 : -1, w = "w" in v ? v.w : undefined; return `${z} ${w ?? "none"} ${("z" in v ? v.z : undefined) === w}`; };
  say("conditional", depth({ x: 1, y: 2 }), depth({ x: 1, y: 2, w: undefined }), depth({ x: 1, y: 2, z: 0, w: 0 }), depth({ x: 1, y: 2, z: NaN, w: NaN }), depth({ x: 1, y: 2, z: 3, w: undefined }));
  const a = [1, NaN, , 0, 5] as number[], b = new Float32Array([1, NaN, 2, -0]), same: boolean[] = [], or: number[] = [];
  for (let i = 0; i < 6; i++) { same.push(a[i] === b[i], a[i] !== b[i], a[i] === a[i]); or.push((i % 2 ? a[i] : b[i]) ?? 9, (i > 3 ? undefined : a[i]) ?? -i); }
  say("elements", same.map((s) => (s ? 1 : 0)).join(""), or.join());
  const pair: readonly [number, number, number] = [4, 5, 6]; let sum = "";
  for (let i = 0; i < 4; i++) { const at = pair[i], j = i as 0 | 1 | 2; sum += `${at}|${at === pair[i]}|${(i < 3 ? pair[j] : 0) + 1};`; }
  say("tuple", sum);
}
