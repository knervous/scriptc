// Unions of strings, booleans, numbers, units and references are held without a box: each arm is told apart by what it is.
// Every kind of arm goes through every use: tests, equality, conversion between unions, keys, slots, text, promises, untyped code.
const log: string[] = [];
const say = (...parts: unknown[]): void => { log.push(parts.map((p) => (Object.is(p, -0) ? "-0" : String(p))).join(" ")); };

class Shape { readonly name: string; constructor(name: string) { this.name = name; } area(): number { return 0; } }
class Square extends Shape { readonly side: number; constructor(side: number) { super("square"); this.side = side; } override area(): number { return this.side * this.side; } }
interface Point { x: number; y: number }
type Scalar = string | number | boolean | null | undefined;
type Mixed = Scalar | Point | Shape;
type Child = Child[] | Shape | string | number | null | false;

const scalars: Scalar[] = ["", "a", "0", 0, -0, NaN, 1.5, 4294967296, Infinity, true, false, null, undefined];
const point: Point = { x: 1, y: 2 }, square = new Square(3), plain = new Shape("plain");
const all: Mixed[] = [...scalars, point, square, plain];

function kind(v: Mixed): string {
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  if (typeof v === "string") return `string:${v.length}:${v}`;
  if (typeof v === "number") return `number:${Object.is(v, -0) ? "-0" : v}`;
  if (typeof v === "boolean") return `boolean:${v}`;
  if (v instanceof Shape) return `${v.name}:${v.area()}`;
  return `point:${v.x + v.y}`;
}
for (const v of all) say("kind", kind(v), typeof v, v ? "truthy" : "falsy", v == null, v ?? "default", v === true, v === "a", v === 0, v === point, v === square);

// Every value against every other: ===, Object.is, a Set's and a Map's equality, includes.
let strict = "", same = "";
for (const a of all) for (const b of all) { strict += a === b ? 1 : 0; same += Object.is(a, b) ? 1 : 0; }
say("equal", strict); say("same", same);
const set = new Set<Mixed>(all), map = new Map<Scalar, number>();
all.forEach((v) => set.add(v)); scalars.forEach((v, i) => map.set(v, (map.get(v) ?? 0) * 10 + i + 1));
say("set", set.size, all.every((v) => set.has(v)), set.has({ x: 1, y: 2 }), set.delete(NaN), set.has(NaN), set.has("NaN"), [...set].map(kind).join());
say("map", map.size, [...map].map(([k, v]) => `${String(k)}=${v}`).join());

// Into wider and narrower unions, by assignment, by narrowing, through functions, fields and arrays.
const widen = (v: string | number): Mixed => v, only = (v: Mixed): string | null => (typeof v === "string" ? v : null), noText = (v: Scalar): number | boolean | null | undefined => (typeof v === "string" ? v.length : v);
interface Slot { v: Mixed; w?: string | number; readonly k: string | boolean }
const slot: Slot = { v: widen("w"), k: false };
say("slot", kind(slot.v), slot.w, slot.k, kind(widen(7)), only("s"), only(5), only(point), scalars.map(noText).map((v) => (Object.is(v, -0) ? "-0" : String(v))).join());
for (const v of all) { slot.v = v; if (typeof v === "string" || typeof v === "number") slot.w = v; const copy = { ...slot, k: true }; if (kind(copy.v) !== kind(v)) say("lost", kind(v)); }
say("last", kind(slot.v), slot.w);
let running: string | number | boolean = 0;
for (const v of scalars) running = typeof v === "string" ? running + v : typeof v === "number" ? (typeof running === "number" ? running + v : v) : v ?? running;
say("running", running, typeof running);

// Nested children, as an interface runtime flattens them.
function flat(c: Child, out: (Shape | string)[]): (Shape | string)[] {
  if (Array.isArray(c)) { for (const x of c) flat(x, out); return out; }
  if (c === null || c === false) return out;
  out.push(typeof c === "number" ? String(c) : c);
  return out;
}
say("flat", flat(["a", 1, null, [square, false, ["b", -0, 2.5]], [], "", plain], []).map((x) => (typeof x === "string" ? `"${x}"` : x.name)).join());

// Several reference arms beside scalars, with functions and arrays among them.
type Many = string | number | number[] | Point | (() => number);
const many: Many[] = ["m", 2, [1, 2, 3], point, () => 42];
const size = (v: Many): number => typeof v === "string" ? v.length : typeof v === "number" ? v : typeof v === "function" ? v() : Array.isArray(v) ? v.length : v.y;
say("many", many.map(size).join(), many.map((v) => many.findIndex((w) => w === v)).join());

// Untyped code sees each arm as itself, and hands it back.
const loose = (v: any): any => { log.push(`any ${typeof v} ${v === null ? "null" : typeof v === "object" ? Object.keys(v).join("+") : String(v)}`); return v; };
for (const v of all) { const back: Mixed = loose(v); if (!Object.is(back, v)) say("changed", kind(v), kind(back)); }
say("json", JSON.stringify(scalars), JSON.stringify({ a: scalars[1], n: scalars[11], u: scalars[12], b: scalars[9], x: scalars[6] }), `${scalars[6]}${scalars[9]}${scalars[11]}${scalars[12]}`);
const parsed: { v: string | number | boolean | null }[] = JSON.parse('[{"v":"s"},{"v":1},{"v":false},{"v":null},{"v":""}]');
say("parsed", parsed.map((p) => `${typeof p.v}:${p.v}`).join());

// Through closures, generators, thrown values, promises and async functions.
const later: (() => Mixed)[] = all.map((v) => () => v);
say("closures", later.map((f) => kind(f())).join() === all.map(kind).join());
function* each(vs: readonly Mixed[]): Generator<Mixed, string | number, string | null> { let got: string | null = null; for (const v of vs) got = (yield v) ?? got; return got ?? vs.length; }
const it = each(all); let text = "", step = it.next("");
while (!step.done) { text += kind(step.value) + ";"; step = it.next(text.length > 60 ? "z" : null); }
say("generator", text, step.value);
const failed = (v: Mixed): string => { try { throw v; } catch (e) { return `${typeof e}:${e === v}`; } };
say("thrown", failed("t"), failed(4), failed(false), failed(null), failed(square));
type Wide = string | number | boolean | Point | Shape | number[] | null;
async function settle<T extends Mixed>(v: T): Promise<T> { await null; return v; }
async function wide(i: number): Promise<Wide> { await null; return ([ "p", 3, false, point, square, [7, 8], null ] as Wide[])[i]!; }
async function main(): Promise<void> {
  const got: string[] = [];
  for (const v of all) got.push(kind(await settle(v)));
  say("await", got.join() === all.map(kind).join(), (await Promise.all(scalars.map((v) => settle(v)))).map((v) => String(v)).join());
  for (let i = 0; i < 7; i++) { const v = await wide(i); say("wide", Array.isArray(v) ? v.join("+") : kind(v)); }
  const first: Scalar = await Promise.race([settle<Scalar>("r"), new Promise<Scalar>(() => {})]), page: string | number | null = await Promise.resolve(null);
  say("race", first, page, await Promise.resolve<string | number>("q").then((v) => (typeof v === "string" ? v + 1 : v)));
}
void main().then(() => { console.log(log.join("\n")); }, (e: unknown) => { console.log("failed", String(e)); console.log(log.join("\n")); });
