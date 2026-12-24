// A record field named `prototype` is data, and an untyped keyed write to a dictionary replaces no method: the classes of
// the program keep their methods, called directly. (Counted as replacements, either made every method of every class
// replaceable, each call of one tested the instance's properties first, and a class with no untyped view threw there.)
class Stamps { prototype = new Uint16Array(4); count = 0; add(id: number): void { this.prototype[this.count++] = id; } }
class Vec { private changed = 0; constructor(private xv: number, private readonly notify: (() => void) | null) {}
  get x(): number { return this.xv; } set x(v: number) { this.xv = v; this.touch(); }
  touch(): void { this.changed++; this.notify?.(); } get writes(): number { return this.changed; } }
interface Point { x: number }
interface Camera { readonly position: Point; placed: { prototype: string; at: number }[] }
let told = 0;
const camera: Camera = { position: new Vec(1, () => { told++; }), placed: [] };
const plain: Camera = { position: { x: 5 }, placed: [] };
function move(c: Camera, by: number): number { c.position.x += by; c.placed.push({ prototype: 'oak', at: c.position.x }); return c.position.x; }
const settings: Record<string, unknown> = {};
const patch: Record<string, unknown> = JSON.parse('{"a":1,"touch":2}');
for (const key of Object.keys(patch)) settings[key] = patch[key];
const stamps = new Stamps(); stamps.add(7); stamps.add(9);
console.log(move(camera, 2), move(plain, 1), told, (camera.position as Vec).writes, stamps.prototype.join(), stamps.count);
console.log(camera.placed.map((p) => `${p.prototype}@${p.at}`).join(), JSON.stringify(settings));
