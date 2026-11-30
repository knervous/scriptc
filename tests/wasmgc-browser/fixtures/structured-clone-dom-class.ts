// @world: dom-only
// @refuse: structuredClone of a 'Tracked' instance into a slot of its class
// structuredClone of a class instance in a browser project is a plain object of the instance's own data properties, with
// no prototype link (no methods, no accessors). A result the program types as the class cannot hold that object, so the
// compiler refuses it by name (structured-clone-dom-class-untyped clones an instance whose result stays untyped).
class Tracked { x = 1; y = 2; label = "t"; get length(): number { return Math.hypot(this.x, this.y); } scale(k: number): void { this.x *= k; } }
const t = new Tracked();
t.x = 3;
const c = structuredClone(t);
console.log(c instanceof Tracked, Object.getPrototypeOf(c) === Object.prototype, JSON.stringify(c), Object.keys(c).join());
t.scale(2);
console.log(t.x, t.length, JSON.stringify(c));
