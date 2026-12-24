// @options: {"interfaceClassArms": true}
// @expect: 12 - true - hidden,tags
// @expect: 28 - true page hidden,tags,into
// @expect: 2 - - - size
// @expect: 0 - - - 
// @expect: declared 4,20 returned 1,3 arrow 2,16
// @expect: member 4,1 element 1,2,4 below 4,3,0 fallback 5,4,1
// @expect: assigned 20 default 4 awaited j 1 nested 1,2,16
// @expect: logical 1,0 comma 2
// @expect: kept true 7 renamed 7
// @expect: also a class 1 true 3
// @expect: tagged circle 3 square 4
// @expect: getter 1 2
// @expect: cast 4 16
// Literals in the branches of a conditional, beside `??`, `||` and `&&`, or below another literal are built as the type expected
// there, as a literal that stands there alone is: they are no layouts of their own of that type. A record held under its own type first is one,
// and stays the same object where the wider type names it.
interface Options { name?: string; size?: number; hidden?: boolean; tags?: string[]; into?: string }
const NONE: Options = {};
function mask(o: Options): number {
  let m = 0;
  if (o.name !== undefined) m |= 1;
  if (o.size !== undefined) m |= 2;
  if (o.hidden !== undefined) m |= 4;
  if (o.tags !== undefined) m |= 8;
  if (o.into !== undefined) m |= 16;
  return m;
}
function show(o: Options | null): void {
  const a = o ?? NONE;
  console.log(mask(a), a.name ?? "-", a.hidden ?? "-", a.into ?? "-", Object.keys(a).join());
}
function hosted(into: string | null): void {
  const tags = ["t"];
  show(into === null ? { hidden: true, tags } : { hidden: true, tags, into });
}
hosted(null);
hosted("page");
show({ size: 1 });
show(null);

const yes = NONE.size === undefined, no = !yes;
const declared: Options = yes ? { hidden: false } : { name: "n" }, other: Options = no ? { size: 1 } : { hidden: true, into: "x" };
const returned = (c: boolean): Options => { return c ? { name: "a" } : { name: "a", size: 2 }; };
const arrow = (c: boolean): Options => (c ? { size: 1 } : { into: "y" });
console.log("declared", [mask(declared), mask(other)].join(), "returned", [mask(returned(yes)), mask(returned(no))].join(), "arrow", [mask(arrow(yes)), mask(arrow(no))].join());

interface Entry { readonly id: number; readonly options: Options }
const below: Entry[] = [{ id: 1, options: { hidden: true } }, { id: 2, options: { name: "a", size: 2 } }, { id: 3, options: {} }];
const entry = (c: boolean): Entry => ({ id: 1, options: c ? { hidden: true } : { name: "b" } });
const list: Options[] = [yes ? { name: "c" } : { size: 1 }, no ? { name: "c" } : { size: 1 }, { hidden: true }];
const orElse = (o?: Options): Options => o ?? { hidden: true, name: "d" };
const orEmpty = (o: Options | null): Options => o || (yes ? { hidden: true } : { into: "z" });
console.log("member", [mask(entry(true).options), mask(entry(false).options)].join(), "element", list.map(mask).join(), "below", below.map((e) => mask(e.options)).join(), "fallback", [mask(orElse()), mask(orEmpty(null)), mask(orElse({ name: "e" }))].join());

let slot: Options = NONE;
slot = no ? { name: "f" } : { hidden: true, into: "g" };
const byDefault = (o: Options = yes ? { hidden: true } : { size: 3 }): number => mask(o);
const nested = (n: number): Options => (n === 0 ? { name: "h" } : n === 1 ? { size: 1 } : { into: "i" });
// (A type of its own, that has no other layout.)
interface Later { name?: string; count?: number }
async function later(c: boolean): Promise<Later> { return c ? { name: "j" } : { count: 1 }; }

const when = (o: Options | false | undefined): number => (o ? mask(o) : 0);
const step = (): void => {};

// Held under its own type: the wider type names the same object.
const held = yes ? { name: "k", size: 1, hidden: true } : { name: "l", size: 2, hidden: false };
const wide: Options = held;
wide.name = "renamed";

// A class beside the literals.
interface Point { x: number; y?: number; moved?: boolean }
class Mark implements Point { x = 1; tag: string; moved?: boolean; constructor(tag: string) { this.tag = tag; } }
const mark = new Mark("m"), place = (n: number): Point => (n === 0 ? mark : n === 1 ? { x: 2, y: 1 } : { x: 3 });
function move(p: Point): Point { p.moved = true; return p; }

type Shape = { kind: "circle"; r: number; label?: string } | { kind: "square"; side: number; label?: string };
const shape = (c: boolean): Shape => (c ? { kind: "circle", r: 3 } : { kind: "square", side: 4, label: "s" });
const text = (s: Shape): string => (s.kind === "circle" ? "circle " + s.r : "square " + s.side);

// A getter that stands for a data field keeps the record its own.
let reads = 0;
interface Sized { size: number; title?: string }
const sized = (c: boolean): Sized => (c ? { get size() { return ++reads; } } : { size: 9 });

const cast = (c: boolean): Options => (c ? { hidden: true } : { into: "q" }) as unknown as Options;

async function main(): Promise<void> {
  console.log("assigned", mask(slot), "default", byDefault(), "awaited", (await later(true)).name, (await later(false)).count, "nested", [0, 1, 2].map((n) => mask(nested(n))).join());
  console.log("logical", [when(yes && { name: "m" }), when(no && { name: "m" })].join(), "comma", mask((step(), { size: 1 })));
  console.log("kept", held.name === "renamed" && (wide as object) === held, mask(wide), held.name, mask(held));
  console.log("also a class", place(0).x, move(place(0)) === mark && mark.moved === true, move(place(2)).x);
  console.log("tagged", text(shape(true)), text(shape(false)));
  const s = sized(true);
  console.log("getter", s.size, s.size);
  console.log("cast", mask(cast(true)), mask(cast(false)));
}
void main();
