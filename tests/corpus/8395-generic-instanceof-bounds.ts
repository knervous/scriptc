// instanceof a generic class through a typed Symbol.hasInstance: the parameters are their bounds, not any.
class Geometry { id = 1; kind(): string { return "geometry"; } }
class Plane extends Geometry { width = 2; }
class Base { name = "base"; declare static readonly [Symbol.hasInstance]: <T>(this: abstract new (...args: never[]) => T, value: unknown) => value is T; }
class Mesh<G extends Geometry = Geometry> extends Base { geometry: G; constructor(g: G) { super(); this.geometry = g; } }
class Inst<G extends Geometry = Geometry> extends Mesh<G> { count = 3; }
class Crate extends Mesh<Plane> { lid = 1; constructor() { super(new Plane()); } }
const things: Base[] = [new Mesh(new Plane()), new Base(), new Crate(), new Inst(new Geometry())];
for (const t of things) {
  if (t instanceof Mesh) console.log(t.geometry.kind(), t.geometry.id, t.geometry instanceof Plane); else console.log("no mesh", t.name);
  if (t instanceof Inst) console.log("inst", t.count, t.geometry.id);
  if (t instanceof Crate) console.log("crate", t.lid, t.geometry.width);
}
