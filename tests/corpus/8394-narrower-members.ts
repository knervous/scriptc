// Optional and nullable members of a shared type parameter, and an override with narrower classes than its base.
class Geometry { id = 1; } class Plane extends Geometry { width = 2; size(): number { return this.width; } }
class Mesh<G extends Geometry = Geometry> { spare: G | null = null; later?: G; get(): G | undefined { return this.later; } }
const m = new Mesh<Plane>(), w: Mesh = m;
console.log(m.later?.width, m.get()?.width, m.spare?.width, m.later?.size());
m.later = new Plane(); m.spare = m.later; console.log(m.later?.width, m.get()?.width, m.spare?.width, w.get()?.id, m.get()?.size(), m.spare?.size(), m.get()!.width, (m.get() ?? new Plane()).width);
const a = m.get(), b: Plane | null = m.spare; console.log(a?.width, b?.width, a === b);
class Shape { kind(): string { return "g"; } }
class Square extends Shape { width = 2; }
class Holder { value: Shape; constructor(v: Shape) { this.value = v; } swap(next: Shape): Shape { const o = this.value; this.value = next; return o; } }
class SquareHolder extends Holder { override swap(next: Square): Square { console.log(next.width); return super.swap(next) as Square; } }
console.log(new SquareHolder(new Square()).swap(new Square()).width);
abstract class Maker { abstract make(size: number): Shape; take(s: Shape): string { return s.kind(); } }
class SquareMaker extends Maker { make(size: number): Square { const s = new Square(); s.width = size; return s; } override take(s: Square): string { return "square " + s.width; } }
const maker: Maker = new SquareMaker(), squares = new SquareMaker();
console.log(maker.take(maker.make(4)), squares.make(5).width, squares.take(squares.make(6)));
try { if (!maker.take(new Shape()).includes("undefined")) console.log("square"); else throw new TypeError("no width"); } catch (e) { console.log(e instanceof TypeError); }
class Slot<G extends Geometry = Geometry> { geometry: G; constructor(geometry: G) { this.geometry = geometry; } pick(g: G): G { return g; } take(g: G): number { return g.id; } }
const slot = new Slot(new Plane()), wide: Slot = slot;
const take = slot.take, narrow: (g: Plane) => number = wide.take, pick = slot.pick;
console.log(take(new Plane()), narrow(new Plane()), pick(new Plane()).width, [new Plane()].map(slot.pick)[0]!.width);
