// JavaScript classes whose fields are declared in the class body (dyn-class-declared-fields.ts).
export class Quat {
  _x;
  _y;
  _version = 0;
  _onDirty;
  constructor(x, y, onDirty) { this._x = x; this._y = y; this._onDirty = onDirty; }
  set(x, y) { this._x = x; this._y = y; this._version++; this._onDirty(); }
  bump() { this._version += 2; }
  later() { this.extra = this._version; }
}

export class Sub extends Quat {
  own = "sub";
  constructor(x) { super(x, 0, () => {}); this.tail = 1; }
  touch() { this.own = "touched"; this._x = -1; }
}

// A field initializer that runs code: writes made before every field is defined.
export class Early {
  a = this.init();
  b;
  init() { this.b = "early"; this.c = "c"; return "a"; }
  write() { this.b = "written"; }
}

export function keys(o) { return Object.keys(o).join(","); }
export function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k) + "/" + (k in o); }
export function del(o, k) { return delete o[k]; }
export function json(o) { return JSON.stringify(o, (k, v) => (typeof v === "function" ? "fn" : v)); }

export function run(log) {
  let dirty = 0;
  const q = new Quat(1, 2, () => { dirty++; });
  q.set(3, 4);
  q.bump();
  log(`${keys(q)} v=${q._version} dirty=${dirty}`);
  q.later();
  log(keys(q));
  log(`delete _x: ${del(q, "_x")} ${own(q, "_x")} ${keys(q)}`);
  q.set(5, 6);
  log(`after set: ${own(q, "_x")} ${keys(q)} ${json(q)}`);
  const r = new Quat(7, 8, () => {});
  log(`fresh: ${keys(r)}`);
  delete r[["_ver", "sion"].join("")];
  r._version = 5;
  log(`computed delete then write: ${keys(r)} v=${r._version}`);
  const s = new Sub(9);
  s.touch();
  s.set(1, 1);
  log(`sub: ${keys(s)} ${json(s)}`);
  const e = new Early();
  e.write();
  log(`early: ${keys(e)} ${json(e)}`);
}
