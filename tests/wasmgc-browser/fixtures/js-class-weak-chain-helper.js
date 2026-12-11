// Nested weak maps keyed by class instances whose classes have no prototype data (an event dispatcher and its
// subclasses), as a renderer caches state per object, material and camera.
export class Dispatcher { constructor() { this._listeners = undefined; } on(type, fn) { (this._listeners ??= {})[type] = fn; return this; } }
export class Node3 extends Dispatcher { constructor(name) { super(); this.name = name; this.children = []; } }
export class Material extends Dispatcher { constructor(color) { super(); this.color = color; } }
export class Camera extends Node3 { constructor() { super("camera"); this.fov = 60; } }
export class ChainMap {
  constructor() { this.weakMaps = {}; }
  _getWeakMap(keys) { const length = keys.length; let w = this.weakMaps[length]; if (w === undefined) { w = new WeakMap(); this.weakMaps[length] = w; } return w; }
  get(keys) { let map = this._getWeakMap(keys); for (let i = 0; i < keys.length - 1; i++) { map = map.get(keys[i]); if (map === undefined) return undefined; } return map.get(keys[keys.length - 1]); }
  set(keys, value) { let map = this._getWeakMap(keys); for (let i = 0; i < keys.length - 1; i++) { const key = keys[i]; if (map.has(key) === false) map.set(key, new WeakMap()); map = map.get(key); } map.set(keys[keys.length - 1], value); return this; }
  delete(keys) { let map = this._getWeakMap(keys); for (let i = 0; i < keys.length - 1; i++) { map = map.get(keys[i]); if (map === undefined) return false; } return map.delete(keys[keys.length - 1]); }
}
export class DataMap { constructor() { this.data = new WeakMap(); } get(object) { let map = this.data.get(object); if (map === undefined) { map = {}; this.data.set(object, map); } return map; } has(object) { return this.data.has(object); } }
export function views(o) {
  const forIn = []; for (const k in o) forIn.push(k);
  return [Object.keys(o).join(","), forIn.join(","), Object.getOwnPropertyNames(o).join(","), Reflect.ownKeys(o).length, JSON.stringify(o), Object.keys({ ...o }).join(","), Object.keys(Object.assign({}, o)).join(","), "x" in o, Object.hasOwn(o, "x")].join(" | ");
}
export function run() {
  const a = new Node3("a"), b = new Node3("b"), m = new Material(7), cam = new Camera(), out = [];
  const chain = new ChainMap(), data = new DataMap();
  out.push(views(a), views(cam));
  chain.set([a, m, cam], "a-m-cam").set([b, m, cam], "b-m-cam").set([a, m], "a-m");
  out.push(chain.get([a, m, cam]), chain.get([b, m, cam]), chain.get([a, m]), chain.get([b, m]), chain.get([m, a, cam]));
  data.get(a).version = 1; data.get(a).version++; data.get(m).uses = 3;
  out.push(JSON.stringify(data.get(a)), JSON.stringify(data.get(m)), data.has(b), data.has(cam));
  a.on("x", () => 1); a.x = 5; m.extra = true;
  out.push(views(a), views(m), views(cam));
  out.push(chain.delete([a, m, cam]), chain.get([a, m, cam]), chain.get([b, m, cam]), chain.delete([a, m, cam]));
  delete a.x;
  out.push(views(a), data.get(a).version, chain.get([a, m]));
  const many = [];
  for (let i = 0; i < 200; i++) { const n = new Node3("n" + i); chain.set([n, m], i); many.push(n); }
  let sum = 0; for (const n of many) sum += chain.get([n, m]);
  out.push(sum, views(many[199]));
  return out.join("\n");
}
// A class whose bag is made over a prototype chosen among its subclasses', with an id defined at construction.
let ids = 0;
export class Mesh3 extends Node3 { constructor(name) { super(name); Object.defineProperty(this, "id", { value: ids++ }); } describe() { return "mesh " + this.name; } }
export class Quad3 extends Mesh3 { describe() { return "quad " + this.name; } }
export function chosen() {
  const m = new Mesh3("m"), q = new Quad3("q"), mat = new Material(1), chain = new ChainMap(), seen = new WeakSet(), out = [];
  chain.set([m, mat], 1).set([q, mat], 2); seen.add(q);
  out.push(chain.get([m, mat]), chain.get([q, mat]), seen.has(q), seen.has(m), m.id, q.id, views(m), views(q), q.describe());
  q.extra = 3; chain.delete([m, mat]);
  out.push(chain.get([m, mat]), chain.get([q, mat]), views(q), "id" in q, Object.getOwnPropertyNames(q).join(","));
  return out.join("\n");
}
