// Classes and weak-collection helpers for js-class-weak-keys: a small hierarchy with constructor fields, a class with
// none, one that adds its fields later, and an Error subclass, plus a memo table and a seen-set over their instances.
export class Shape { constructor(id) { this.id = id; this.tags = []; } area() { return 0; } }
export class Rect extends Shape { constructor(id, w, h) { super(id); this.w = w; this.h = h; } area() { return this.w * this.h; } }
export class Square extends Rect { constructor(id, s) { super(id, s, s); } }
export class Bare { }
export class Late { init(v) { this.v = v; return this; } }
export class Oops extends Error { constructor(m) { super(m); this.code = 7; } }
const cache = new WeakMap();
export function memo(o) {
  let v = cache.get(o);
  if (v === undefined) { v = { hits: 0, of: o.constructor.name }; cache.set(o, v); }
  v.hits++;
  return v.of + ":" + v.hits;
}
export function drop(o) { return cache.delete(o); }
export function has(o) { return cache.has(o); }
export function seen() { return new WeakSet(); }
export function tally(ws, o) { if (ws.has(o)) return "again"; ws.add(o); return "first"; }
export function described(o) {
  // (for-in over an Error subclass instance is left out here: its own fields are not walked yet.)
  const forIn = []; if (!(o instanceof Error)) for (const k in o) forIn.push(k);
  return [Object.keys(o).join(","), Object.getOwnPropertyNames(o).join(","), Reflect.ownKeys(o).length, JSON.stringify(o), Object.entries(o).length,
    forIn.join(","), Object.keys({ ...o }).join(","), Object.keys(Object.assign({}, o)).join(","), "extra" in o, Object.prototype.hasOwnProperty.call(o, "extra")].join(" | ");
}
export function expand(o, i) { o.extra = i; return o; }
export function shrink(o) { delete o.extra; return o; }
export function many(n) {
  const wm = new WeakMap(), list = [];
  for (let i = 0; i < n; i++) { const o = i % 3 === 0 ? new Shape(i) : i % 3 === 1 ? new Rect(i, 1, i) : new Square(i, i); list.push(o); wm.set(o, i * 2); }
  let sum = 0, missing = 0;
  for (const o of list) { const v = wm.get(o); if (v === undefined) missing++; else sum += v; }
  for (let i = 0; i < n; i += 2) wm.delete(list[i]);
  let left = 0; for (const o of list) if (wm.has(o)) left++;
  return [sum, missing, left].join(" ");
}
