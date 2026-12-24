// @ts-nocheck
// Locals read from untyped values and used in arithmetic, with receivers whose members are numbers, strings, missing,
// BigInts and objects with valueOf: each step is JavaScript's, in JavaScript's order.
export class V3 {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
  apply(m) {
    const x = this.x, y = this.y, z = this.z, e = m.elements;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    return this;
  }
  dot(v) { const x = this.x, y = v.y; return x * v.x + this.y * y + this.z * v.z; }
}
const m4 = (...n) => ({ elements: n });
export function run(log) {
  const show = (v) => [v.x, v.y, v.z].map((n) => (Object.is(n, -0) ? "-0" : String(n))).join(",");
  const id = m4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1), t = m4(2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 5, 6, 7, 1);
  log(show(new V3(1, 2, 3).apply(id)));
  log(show(new V3(1.5, -2, 0.1).apply(t)));
  log(show(new V3(-0, 0, -0).apply(id)));
  log(show(new V3("1", "2", "3").apply(t)));
  log(show(new V3(undefined, 2, 3).apply(t)));
  log(show(new V3(1, null, true).apply(t)));
  log(show(new V3(1, 2, 3).apply({ elements: [1, 2] })));
  const order = [];
  const n = (name, value) => ({ valueOf() { order.push(name); return value; } });
  log(show(new V3(n("x", 1), n("y", 2), n("z", 3)).apply(t)));
  log(order.join(""));
  log(String(new V3(2n, 3n, 4n).dot(new V3(5n, 6n, 7n))));
  try { new V3(1n, 2, 3).apply(t); log("no error"); } catch (e) { log(`${e.constructor.name}`); }
  let sum = 0;
  const v = new V3(0.25, 0.5, 0.75);
  for (let i = 0; i < 200; i++) sum += v.dot(new V3(i, i * 0.5, "2"));
  log(String(sum));
}
