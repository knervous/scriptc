// A generic class whose parameter is bounded by a class is one class for every argument when the program mixes them:
// Mesh<Plane, Basic> goes where Mesh is expected, and reads of it give a Plane again.
class Geometry { id = 1; kind(): string { return "geometry"; } }
class Plane extends Geometry { width = 2; override kind(): string { return "plane"; } }
class Sphere extends Geometry { radius = 3; override kind(): string { return "sphere"; } }
class Material { opacity = 1; }
class Basic extends Material { color = 5; }
class Base { name = "base"; }
class Mesh<G extends Geometry = Geometry, M extends Material = Material> extends Base {
  geometry: G;
  material: M;
  spare: G | null = null;
  later?: M;
  next: Mesh<G, M> | null = null;
  kin: Mesh<G, M>[] = [];
  private old: G[] = [];
  constructor(geometry: G, material: M) { super(); this.geometry = geometry; this.material = material; }
  get shape(): G { return this.geometry; }
  set shape(value: G) { this.old.push(this.geometry); this.geometry = value; }
  previous(): G | undefined { return this.old[this.old.length - 1]; }
  first(): G | null { return this.old.length > 0 ? this.old[0]! : null; }
  copy() { const c = new Mesh(this.geometry, this.material); c.next = this; return c; }
  same(other: Mesh<G, M>): boolean { return other.geometry === this.geometry; }
  pick(a: G): G { return a; }
}
class Instanced<G extends Geometry = Geometry, M extends Material = Material> extends Mesh<G, M> {
  count: number;
  constructor(geometry: G, material: M, count: number) { super(geometry, material); this.count = count; }
  override pick(a: G): G { this.count++; return a; }
}
class Wall extends Mesh<Plane, Basic> {
  constructor() { super(new Plane(), new Basic()); }
  area(): number { return this.geometry.width * 2 + this.material.color + this.shape.width; }
  override pick(a: Plane): Plane { a.width += 1; return a; }
}
function kinds(list: Mesh[]): string { return list.map((m) => m.geometry.kind()).join(" "); }
function width(m: Mesh<Plane>): number { return m.geometry.width; }
function shapeOf<G extends Geometry>(m: Mesh<G>): G { return m.geometry; }
const wall = new Wall(), many = new Instanced(new Sphere(), new Basic(), 4), label = new Mesh(new Plane(), new Basic());
console.log(kinds([wall, many, label]), wall.area(), width(wall), width(label), shapeOf(wall).width, shapeOf(many).radius);
label.shape = new Plane();
label.shape.width = 9;
label.geometry.width++;
label.shape.width += 0.5;
console.log(label.geometry.width, label.previous()?.width, label.first()!.width, label.spare?.width, label.spare === null);
label.spare = new Plane();
if (label.spare) console.log(label.spare.width, label.spare.kind());
const spare: Plane | null = label.spare;
console.log(spare?.width);
label.later = new Basic();
console.log(label.later.color, label.later?.color, many.later?.color);
const { geometry, material: paint } = label;
console.log(geometry.width, paint.color);
const { spare: extra = new Plane() } = label;
console.log(extra?.width);
const copy = label.copy();
console.log(copy.next === label, copy.next!.geometry.width, copy.same(label), copy.geometry.width);
label.kin.push(copy, label);
for (const k of label.kin) console.log(k.geometry.width, k.material.color);
console.log(label.kin.map((k) => k.geometry.width).join(), label.kin[0]?.geometry.width);
console.log(many.pick(new Sphere()).radius, many.count, wall.pick(new Plane()).width, label.pick(geometry).width);
const things: Base[] = [wall, many, label, new Base()];
console.log(things.filter((t): boolean => t instanceof Mesh).length, things.filter((t): boolean => t instanceof Instanced).length);
const wide: Mesh = label;
const g = wide.geometry;
if (g instanceof Plane) console.log("plane", g.width);
if (wide.geometry instanceof Plane) console.log("plane", wide.geometry.width);
if (wide.material instanceof Basic) wide.material.color = 11;
console.log((wide.material as Basic).color, label.material.color);
const back = wide as Mesh<Plane, Basic>;
console.log(back.geometry.width, back === label);
const slots = new Map<string, Mesh<Plane>>([["a", label]]), any: Array<Mesh | null> = [null, ...slots.values()];
console.log(slots.get("a")!.geometry.width, any.length, any[1]?.geometry.kind());
const make = (size: number): Mesh<Plane, Basic> => { const m = new Mesh(new Plane(), new Basic()); m.geometry.width = size; return m; };
const made = [1, 2, 3].map(make);
made.forEach((m) => { m.material.color = m.geometry.width * 2; });
console.log(made.map((m) => m.material.color).join(), kinds(made));
let held: Mesh<Sphere> | Mesh<Plane> = new Mesh(new Sphere(), new Material());
console.log(held.geometry.kind());
held = label;
console.log(held.geometry.kind(), held.geometry.width);
interface Host { readonly mesh: Mesh<Plane>; all: readonly Mesh[] }
const host: Host = { mesh: wall, all: made };
console.log(host.mesh.geometry.width, host.all.length, kinds([...host.all, host.mesh]));
// A Sphere put in through the wider type: the Plane read throws here, and Node reads undefined.
const wider: Mesh = made[0]!;
wider.geometry = new Sphere();
const misread = (read: () => number | undefined): boolean => { try { if (read() === undefined) throw new TypeError("no width"); return false; } catch (e) { return e instanceof TypeError; } };
console.log(misread(() => made[0]!.geometry.width), misread(() => made[0]!.shape.width), misread(() => made[0]?.geometry.width), misread(() => { const { geometry: g } = made[0]!; return g.width; }), misread(() => made[1]!.geometry.width));
