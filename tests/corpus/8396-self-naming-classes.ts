// A class whose members name instantiations of itself, or of generic classes below it: factories, parts, parents.
class Box<T> {
  static made = 0;
  static readonly zero = new Box<number>(0);
  static last: Box<string> | null = null;
  next: Box<T> | null = null;
  v: T; constructor(v: T) { this.v = v; Box.made++; }
  static num(): Box<number> { return new Box(3); }
  static words(...w: string[]): Box<string>[] { return w.map((x) => new Box(x)); }
  static keep(b: Box<string>): void { Box.last = b; }
  static of<U>(v: U): Box<U> { return new Box(v); }
  static get one(): Box<number> { return new Box(1); }
  static nested(): Box<Box<number>> { return new Box(Box.num()); }
  static table(): Map<string, Box<boolean>> { return new Map([["a", new Box(true)]]); }
  map<U>(f: (v: T) => U): Box<U> { return new Box(f(this.v)); }
  push(v: T): Box<T> { const b = new Box(v); b.next = this; return b; }
}
console.log(Box.num().v, Box.zero.v, Box.words("a", "b").map((b) => b.v).join());
Box.keep(Box.of("kept")); console.log(Box.last?.v, Box.one.v, Box.nested().v.v, Box.table().get("a")?.v);
console.log(Box.num().map((n) => `${n}!`).push("x").next?.v, Box.made, Box.num() instanceof Box);
class Signal<T> { private subs: ((v: T) => void)[] = []; private cur: T; constructor(cur: T) { this.cur = cur; } static counter(): Signal<number> { return new Signal(0); }
  on(f: (v: T) => void): this { this.subs.push(f); return this; } set(v: T): void { this.cur = v; for (const s of this.subs) s(v); } get(): T { return this.cur; } }
const s = Signal.counter().on((v) => console.log("got", v)); s.set(s.get() + 1);
class Root { static make(): Derived<number> { return new Derived(7); } tag = "base"; }
class Derived<T> extends Root { v: T; constructor(v: T) { super(); this.v = v; } static two(): Other<string> { return new Other("o"); } }
class Other<T> extends Derived<number> { w: T; constructor(w: T) { super(1); this.w = w; } }
console.log(Root.make().v, Root.make().tag, Derived.two().w, Derived.two().v);
class Shape {
  static made = 0;
  static solid(): Solid<number> { return new Solid(7); }
  parts: Solid<string>[] = [];
  up: Solid<number> | null = null;
  name = "shape";
  constructor() { Shape.made++; }
  area(): number { return 1; }
  total(): number { return this.parts.reduce((n, p) => n + p.area(), this.area()); }
}
class Solid<T> extends Shape {
  mat: T; constructor(mat: T) { super(); this.mat = mat; }
  area(): number { return 10; }
  static wood(): Plank<boolean> { return new Plank(true); }
}
class Plank<U> extends Solid<string> {
  wet: U; constructor(wet: U) { super("wood"); this.wet = wet; }
  area(): number { return 100; }
}
const shape = new Shape(), some: Shape = Shape.solid();
shape.parts.push(new Solid("stone"), Solid.wood());
shape.up = new Solid(4);
console.log(some.area(), some instanceof Solid, shape instanceof Solid, shape.total(), shape.up.mat, Shape.made);
for (const p of shape.parts) console.log(p.mat, p.name, p.area(), p instanceof Plank, p instanceof Shape);
class Tree<T> { kids: Leaf<T>[] = []; v: T; constructor(v: T) { this.v = v; } }
class Leaf<T> extends Tree<number> { w: T; constructor(w: T) { super(1); this.w = w; } }
const tree = new Tree("a");
tree.kids.push(new Leaf("b"));
console.log(tree.kids[0]!.w, tree.kids[0]!.v, tree.v, new Tree(3).v);
