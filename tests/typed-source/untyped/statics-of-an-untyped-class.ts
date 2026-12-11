class Point { x: number; constructor(x: number) { this.x = x; } twice() { return this.x * 2; } static zero() { return new Point(0); } static k = 5; static get g() { return this.k + 1; }
  static of(x = 7, label?: string) { return (label ?? "none") + x; } static all(...xs: number[]) { return xs.length; } static pair<T>(a: T, b: T) { return [a, b]; } }
class Sub extends Point { static own() { return "own"; } }
class Box<T> { v: T; constructor(v: T) { this.v = v; } static wrap<U>(v: U) { return new Box<U>(v); } static none = 3; static kind() { return "box"; } }
const held: any = { Point, Sub, Box };
const t = (n: string, f: () => unknown) => { try { console.log(n, f()); } catch (e) { console.log(n, "threw", String(e)); } };
t("k", () => held.Point.k); t("g", () => held.Point.g); t("typeof", () => typeof held.Point.zero); t("zero", () => held.Point.zero().twice()); t("none", () => held.Point.none); t("computed", () => held.Point["ze" + "ro"]().twice());
t("of", () => held.Point.of()); t("of 2", () => held.Point.of(2, "two")); t("all", () => held.Point.all(1, 2, 3)); t("pair", () => held.Point.pair("a", "b").join());
t("same", () => held.Point.zero === held.Point.zero); t("sub zero", () => held.Sub.zero().twice()); t("own", () => held.Sub.own()); t("sub k", () => held.Sub.k);
t("wrap", () => held.Box.wrap(4).v); t("box none", () => held.Box.none); t("kind", () => held.Box.kind()); t("missing", () => held.Point.missing());
t("detached", () => { const f = held.Point.of; return f(1); });
// Statics whose `this` is the class they are called on.
class Set0<T> { items: T[]; constructor(items: T[]) { this.items = items; } static empty = new Set0<any>([]); static getEmpty<T>(): Set0<T> { return this.empty; } static size = 2; static sized() { return this.size; } }
class Set1 extends Set0<number> { static size = 9; }
const sets: any = { Set0, Set1 };
t("empty", () => sets.Set0.getEmpty() === Set0.empty); t("sized", () => sets.Set0.sized() + sets.Set1.sized());
