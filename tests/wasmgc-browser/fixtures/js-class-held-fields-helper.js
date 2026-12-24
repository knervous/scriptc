// @ts-nocheck
// Own fields read through typed receivers (`this.x`) before and after a delete, in classes whose construction always
// defines the field and in ones where it may be missing.
class Point {
  constructor(x, y) { this.x = x; this.y = y; }
  sum() { return this.x + this.y; }
  read() { return [this.x, this.y].map(String).join(","); }
}
class Point3 extends Point {
  constructor(x, y, z) { super(x, y); this.z = z; }
  sum() { return super.sum() + this.z; }
}
// The constructor hands the instance out before its last field exists.
class Early {
  constructor(see) { this.a = 1; see(this); this.b = 2; }
  read() { return `${this.a}/${this.b}`; }
}
// A field only one branch of the constructor makes.
class Maybe {
  constructor(on) { this.on = on; if (on) this.extra = "extra"; }
  read() { return `${this.on}/${this.extra}`; }
}
const drop = (o, k) => delete o[k];
export function run(log) {
  // A subclass made in a function, which takes a base field's name with an accessor.
  const Computed = (() => class extends Point {
    get y() { return this.x * 100; }
    set y(v) { this.asked = v; }
  })();
  const p = new Point(1, 2), q = new Point3(1, 2, 3), c = new Computed(4, 5);
  log(`built ${p.sum()} ${p.read()} ${q.sum()} ${q.read()} ${c.sum()} ${c.read()} ${c.asked}`);
  const seen = [];
  const e = new Early((self) => seen.push(self.read()));
  log(`early ${seen[0]} ${e.read()}`);
  log(`maybe ${new Maybe(true).read()} ${new Maybe(false).read()}`);

  // The first delete of the program: from then on a read asks the instance.
  log(`delete ${drop(p, "x")} ${p.read()} ${"x" in p} ${Number.isNaN(p.sum())} ${q.read()}`);
  Point.prototype.x = 50;
  log(`inherited ${p.read()} ${p.sum()} ${q.read()}`);
  p.x = 7;
  log(`added again ${p.read()} ${p.sum()} ${Object.keys(p).join()}`);
  drop(q, "z");
  log(`subclass ${Number.isNaN(q.sum())} ${q.z}`);
  q.z = 30;
  log(`subclass again ${q.sum()}`);
  const fresh = new Point(8, 9);
  log(`fresh ${fresh.read()} ${fresh.sum()}`);
}
