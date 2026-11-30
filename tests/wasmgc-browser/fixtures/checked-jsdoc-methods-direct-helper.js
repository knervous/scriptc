export class Vec {
  constructor(x, y) { this.x = x; this.y = y; }
  /**
   * @param {number} k
   * @returns {Vec}
   */
  scale(k) { this.x = this.x * k; this.y = this.y * k; return this; }
  /**
   * @param {number} dx
   * @param {number} dy
   */
  shift(dx, dy) { this.x += dx; this.y += dy; return this.x + this.y; }
  /** @param {string} sep */
  show(sep) { return this.x + sep + this.y; }
}

export class Vec3 extends Vec {
  constructor(x, y, z) { super(x, y); this.z = z; }
  /** @param {string} sep */
  show(sep) { return this.x + sep + this.y + sep + this.z; }
  /** @param {number} k */
  lift(k) { this.z = this.z + k; return this.z; }
}

export function run(log) {
  const v = new Vec(1, 2);
  log(v.scale(2).show(",") + " " + v.shift(1, 1) + " " + v.show("/"));
  // Untyped arguments: strings, undefined, an object with valueOf.
  log(String(v.shift("1", 2)) + " " + v.show(0) + " " + v.scale(undefined).show(","));
  const w = new Vec(1, 1);
  log(String(w.shift({ valueOf() { return 4; } }, null)) + " " + w.show({ toString() { return "|"; } }));
  const u = new Vec3(1, 2, 3);
  log(u.show(",") + " " + u.lift(1) + " " + u.lift("1") + " " + u.scale(2).show(";"));
  // The method as a value: unbound, through call and apply, and as a callback.
  const shift = Vec.prototype.shift;
  log(String(shift.call(new Vec(0, 0), 2, 3)) + " " + shift.apply(new Vec(1, 1), ["2", 3]) + " " + [1, 2].map((n) => new Vec(n, n).shift(n, "x")).join(","));
  const shows = [];
  for (const o of [v, u]) shows.push(o.show("-"));
  log(shows.join(" ") + " " + (Vec.prototype.scale.length) + " " + Vec.prototype.show.name);
}
