// Values from outside the program under interfaces that only classes of the program are seen to fill: untyped data in a
// field, a list and a dictionary, a page object's member, and what its method answers.
// @known-defect(engine, native, native-any): an interface that only classes fill is stored as the class here; the native page keeps a record arm
// @known-defect-expect(native, native-any): run: exit:1 TypeError: expected Pair
// @known-defect-expect(engine): run: exit:1 TypeError: value from JavaScript does not match the expected union
interface Point { readonly x: number; readonly y: number }
interface Doc { readonly name: string; readonly at?: Point; readonly all: Point[]; readonly by: Record<string, Point> }
class Pair implements Point {
  readonly x: number;
  readonly y: number;
  constructor(x: number, y: number) { this.x = x; this.y = y; }
}
const sum = (p: Point): number => p.x + p.y;
const doc = JSON.parse('{"name":"a","at":{"x":1,"y":2},"all":[{"x":3,"y":4}],"by":{"k":{"x":5,"y":6}}}') as Doc;
console.log(doc.name, doc.at ? sum(doc.at) : "none", doc.all.map(sum).join(), sum(doc.by["k"]!), sum(new Pair(7, 8)));

interface Flag { readonly aborted: boolean }
interface Control { readonly signal: Flag; abort(): void }
class Never implements Flag {
  readonly aborted: boolean = false;
}
const control = new AbortController() as unknown as Control;
let provided: Flag | null = null;
const provide = (flag: Flag): void => { provided = flag; };
const flag = (): Flag => provided ?? control.signal;
console.log(flag().aborted);
provide(new Never());
console.log(flag().aborted);

interface Piece { readonly size: number; slice(from: number, to: number): Piece }
class Zeros implements Piece {
  readonly size: number;
  constructor(size: number) { this.size = size; }
  slice(from: number, to: number): Piece { return new Zeros(to - from); }
}
const cut = (piece: Piece): number => piece.slice(1, 4).slice(0, 2).size;
console.log(cut(new Blob(["abcdef"]) as unknown as Piece), cut(new Zeros(6)));
