// @native-only: engine dyn cannot marshal the literal's accessors the helper defines
// A number written through an object literal's accessor (the TypeScript side holds it unboxed) reaches the literal's
// setter as that number; when the setter is replaced, the accessor deleted or turned into a data property, or the
// object inherits the accessor, the same write site behaves as JavaScript's.
import { child, deleteLevel, makeData, makeDial, replaceSetter } from "./dyn-literal-setter-number-writes-helper.js";

function writeLevels(d: ReturnType<typeof makeDial>, n: number, scale: number): number {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    d.level = i * scale - 0.5;
    sum += d.level;
  }
  return sum;
}

const a = makeDial();
console.log(writeLevels(a, 4, 1.5), a.level, a.writes);
a.level = -0;
console.log(Object.is(a.level, -0), a.writes);
const seen = replaceSetter(a);
console.log(writeLevels(a, 3, 2), seen(), a.writes);
const b = makeDial();
console.log(writeLevels(b, 2, 3), deleteLevel(b));
console.log(writeLevels(b, 3, 1), b.level, b.writes, JSON.stringify(b));
const c = makeDial();
console.log(writeLevels(c, 2, 0.25), makeData(c));
console.log(writeLevels(c, 2, 4), c.level, c.writes);
const d = makeDial();
const e = child(d);
console.log(writeLevels(e, 3, 5), d.level, d.writes, Object.keys(e).length);
