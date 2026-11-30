// Number fields of JavaScript classes read through receivers nothing types, in number contexts: a JSDoc-typed local
// taking the read, untyped arithmetic over reads, a comparison with a number. The fields are written as numbers the
// compiler computes (`this.level = v * 3 + 1`) and as values from untyped code, and the reads meet receivers of the
// class, of a subclass, of another class with the same field names and plain objects. `afterDelete` takes them past a
// property delete (js-number-reads-after-bag-delete).
export class Reading {
  constructor(level = 0, scale = 1) { this.level = level; this.scale = scale; }
  /** @param {number} k */
  grow(k) { const v = +k; this.level = v * 3 + 1; this.scale = v / 4; return this; }
}
export class Damped extends Reading {
  constructor(level, scale) { super(level, scale); this.factor = 0.5; }
}
export class Probe {
  constructor() { this.level = 7; this.scale = 2; }
}
/** @param {Reading} r */
function weight(r) { const l = r.level; return l * r.scale + 1; }
/** @param {Reading} a @param {Reading} b */
function cross(a, b) { return a.level * b.scale - a.scale * b.level; }
/** @param {Reading} r */
function atLeast(r, n) { return r.level >= n && r.scale !== 0; }
function set(o, k, v) { o[k] = v; return o; }
export function run(afterDelete) {
  const out = [];
  const list = [new Reading(), new Reading(2, 3).grow(5), new Damped(4, 0.25), new Damped(1, 1).grow(2), new Probe(), { level: 9, scale: -1 }];
  const pass = (label) => {
    const w = [], c = [], g = [];
    for (let i = 0; i < list.length; i++) {
      w.push(weight(list[i]));
      c.push(cross(list[i], list[(i + 1) % list.length]));
      g.push(atLeast(list[i], 4) ? 1 : 0);
    }
    out.push(`${label} ${w.join(",")} | ${c.join(",")} | ${g.join("")}`);
  };
  pass("start");
  for (let i = 0; i < list.length; i++) if (list[i] instanceof Reading) list[i].grow(i + 0.5);
  pass("grown");
  // Written from untyped code: a number, a negative zero, an infinity (the shadow no longer holds the value).
  set(list[0], "level", 11); set(list[1], "scale", -0); set(list[2], "level", Infinity);
  pass("untyped");
  for (let i = 0; i < list.length; i++) if (list[i] instanceof Reading) list[i].grow(-i);
  pass("regrown");
  const extra = new Reading(3, 3);
  if (afterDelete) { afterDelete(extra); pass("deleted"); }
  list.push(extra.grow(8));
  pass("extra");
  return out.join("\n");
}
