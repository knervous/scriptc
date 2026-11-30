// A subclass constructor redefines a configurable defined property of its base with a new value, at its first
// construction, while hot read sites keep reading the name on instances of other classes that define it and of the
// base: every instance keeps its own value before, during and after.
export class Seed { constructor(v) { Object.defineProperty(this, "core", { configurable: true, enumerable: true, value: { v: v } }); } }
export class Sprout extends Seed { }
export class Root { constructor(v) { Object.defineProperty(this, "core", { configurable: true, value: { v: v * 100 } }); } }
export class Graft extends Seed { constructor(v) { super(v); Object.defineProperty(this, "core", { value: { v: -v } }); } }
const readCore = (o) => o.core.v;
function total(list, rounds) { let s = 0; for (let r = 0; r < rounds; r++) for (const o of list) s += readCore(o); return s; }
export function run() {
  const list = [new Seed(1), new Sprout(2), new Root(3), new Seed(4)], out = [];
  out.push(`before ${total(list, 3000)} ${list.map(readCore).join(",")}`);
  const grafts = [new Graft(5), new Graft(6)];
  out.push(`grafted ${total(list, 3000)} ${total(grafts, 3000)} ${[...list, ...grafts].map(readCore).join(",")}`);
  const more = [new Seed(7), new Root(8), new Sprout(9)];
  out.push(`after ${total([...list, ...more], 3000)} ${more.map(readCore).join(",")}`);
  return out.join("\n");
}
