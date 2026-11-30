// @native-only: engine dyn cannot marshal the literal's accessors the helper defines
// Captured `let`s that a shared closure writes with the numbers it is called with (an accessor setter forwarding its
// argument and the other two bindings): numbers, -0, NaN, the infinities and denormals keep their values; strings,
// undefined, null, booleans, objects with valueOf (called as often as in JavaScript), arrays and a BigInt that arrive
// through the setters or the shared closure are stored and read back unchanged; a string between two numbers, a call
// with a missing argument, a replaced accessor and a second closure reading the same scope behave as JavaScript's.
import { bigWrite, makeGauge, replaceSetter, sum, writeAll } from "./dyn-captured-number-clones-helper.js";

const log: any = {};
const g: any = makeGauge(log);
let total = 0;
for (let i = 0; i < 6; i++) {
  g.p = i * 0.5 + 1;
  g.q = i * -0.25;
  g.r = Math.sin(i) * 3;
  total += g.p + g.q + g.r;
}
console.log(total.toFixed(9), g.mixed, g.commits, log.peek());
g.p = -0;
g.q = 0 / 0;
g.r = 1 / 0;
console.log(Object.is(g.p, -0), Number.isNaN(g.q), g.r, g.mixed, log.peek());
g.p = 5e-324;
g.q = -1 / 0;
g.r = 1.7976931348623157e308;
console.log(g.p, g.q, g.r, g.mixed);

let calls = 0;
const counted = { valueOf() { calls++; return 4; } };
const odd: any[] = ["0.5", "abc", "", undefined, null, true, false, counted, [2], [1, 2]];
for (const v of odd) {
  try {
    g.q = v;
    console.log(log.peek(), g.mixed, String(sum(g)));
  } catch (e) {
    console.log("threw", (e as Error).name, (e as Error).message);
  }
}
console.log("valueOf calls", calls);
console.log(bigWrite(g), log.peek());
g.r = 2;
console.log(log.peek(), g.mixed);

// A string between numbers, through the setters and through the closure itself.
g.p = 1; g.p = "7"; g.p = 3;
console.log(log.peek(), g.mixed, sum(g));
g.put(1, "2", 3);
console.log(log.peek(), g.mixed);
g.put(4, 5);
console.log(log.peek(), g.mixed);
g.put(6, 7, 8, 9);
console.log(log.peek(), g.mixed, g.commits);
console.log(writeAll(g, 1.5, "x", null), log.peek());
console.log(writeAll(g, 2, 3, 4), log.peek(), sum(g));

// A replaced setter on one gauge leaves the others' scopes alone.
const other: any = {};
const h: any = makeGauge(other);
const seen = replaceSetter(h);
h.p = 9;
g.p = 10;
console.log(h.p, seen(), g.p, log.peek());

// The same writes through the helper's own (inferred) type: the setters take the numbers as the TypeScript side holds them.
const typedLog: any = {};
const t = makeGauge(typedLog);
let acc = 0;
for (let i = 0; i < 5; i++) {
  t.p = i * 0.75 - 2;
  t.q = Math.cos(i) * 2;
  t.r = -i;
  acc += t.commits;
}
console.log(acc, t.mixed, typedLog.peek(), Object.is(t.r, -0));
t.r = -0;
console.log(Object.is(t.r, -0), t.mixed, sum(t));
