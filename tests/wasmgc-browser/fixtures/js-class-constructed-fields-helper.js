// Fields a JavaScript class's construction defines, read and written through untyped values.
let made = 0;
export class Point {
  constructor(x = 0, y = 0) {
    Point.prototype.isPoint = true;
    this.x = x;
    this.y = y;
    const sum = x + y;
    this.sum = sum;
    this.tag = describe(this);
    this.late = 1;
  }
}
function peek(o) { return `${o.a} ${o.b} ${o.extra}`; }
function describe(p) { return `x=${p.x} late=${p.late}`; }
export class Base {
  constructor() {
    this.kind = "base";
    Object.defineProperty(this, "id", { value: made++ });
    const parts = [];
    function note() { parts.push(1); }
    note();
    Object.defineProperties(this, { size: { enumerable: true, configurable: true, value: parts.length } });
    this.list = parts;
  }
}
export class Derived extends Base {
  constructor(v = new Point(1, 2)) {
    super();
    this.kind = "derived";
    this.point = v;
    this.count = 3;
  }
}
export class Leaky {
  constructor() {
    this.a = 1;
    this.peek = this.seen();
    this.b = 2;
  }
  seen() { return peek(this); }
}
export class LeakyChild extends Leaky {
  constructor() {
    super();
    this.extra = 3;
  }
}
export class Guarded {
  constructor() {
    this.plain = 1;
    this.value = 2;
  }
  set value(v) { this._v = v * 10; }
  get value() { return this._v; }
}
export function read(o, k) { return o[k]; }
export function show(o) { return [o.x, o.y, o.sum, o.tag, o.late, o.kind, o.size, o.count, o.point?.x, o.a, o.b, o.peek, o.extra, o.plain, o.value].map((v) => `${v}`).join(","); }
export function bump(o) { o.x = o.x + 1; o.count = (o.count ?? 0) + 1; return show(o); }
export function remove(o, k) { return delete o[k]; }
export function keys(o) { return ["x", "y", "sum", "tag", "late", "kind", "id", "size", "list", "point", "count", "a", "b", "peek", "extra", "plain", "value", "_v"].map((k) => k in o ? (Object.prototype.hasOwnProperty.call(o, k) ? k : `^${k}`) : "-").join(""); }
