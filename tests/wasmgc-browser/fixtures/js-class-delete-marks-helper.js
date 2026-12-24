// @ts-nocheck
// Deletes on plain objects and functions, which take no class's field away, then deletes on class instances by
// each route, with typed (`this.x`) and untyped (`get(o)`) reads of the fields around them.
class Box {
  constructor(v, w) { this.v = v; this.w = w; }
  read() { return `${this.v}/${this.w}`; }
  drop(k) { delete this[k]; return this.read(); }
}
const drop = (o, k) => delete o[k];
const get = (o) => `${o.v}/${o.w}`;
export function run(log) {
  const cache = { a: 1, b: 2, v: 3 }, fn = () => 1;
  const a = new Box(1, 2), b = new Box(5, 6), c = new Box(9, 10), d = new Box(20, 21);
  const all = (label) => log(`${label}: ${[a, b, c, d].map((x) => `${x.read()},${get(x)}`).join(" ")}`);
  fn.v = 4;
  all("before");
  for (const key of ["a", "v"]) delete cache[key];
  delete fn.v;
  log(`plain ${Object.keys(cache).join()} ${fn.v}`);
  all("plain deletes");
  // By a constant key, a key held in a variable, `this[k]`, and a helper that deletes from anything.
  delete a.v;
  all("constant");
  for (const key of ["w"]) delete b[key];
  all("variable");
  log(`this ${c.drop("v")}`);
  log(`helper ${drop(cache, "b")} ${drop(d, "w")}`);
  all("each");
  a.v = 100;
  log(`again ${a.read()} ${get(a)} ${Object.keys(a).join()}`);
}
