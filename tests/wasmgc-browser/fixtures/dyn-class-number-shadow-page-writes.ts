// @native-only: engine dyn cannot marshal the class value its key dispatcher reads
// Page code writes a JavaScript class instance's untyped field through the instance's page facade (a number, a
// string, undefined) between compiled numeric writes, and compiled code then reads the field (in arithmetic, a getter
// and strict equality) as JavaScript does.
import { Meter } from "./dyn-class-number-shadow-page-writes-helper.js";
const h: any = globalThis;
const m = new Meter(1.5);
m.bump(2);
m.put(3.5);
console.log(`${m.n} ${m.twice()} ${m.is(3.5)}`);
h.auditMutate(m);
console.log(`${m.n} ${m.twice()} ${m.is(9)}`);
m.put(1);
h.Reflect.set(m, "n", "4");
console.log(`${m.n} ${typeof m.n} ${m.twice()} ${m.is("4")}`);
m.bump(0.25);
console.log(`${m.n} ${m.twice()}`);
h.Reflect.set(m, "n", undefined);
console.log(`${String(m.n)} ${m.twice()} ${m.is(undefined)} ${h.auditKeys(m)}`);
m.put(5);
m.bump(0.5);
console.log(`${m.n} ${m.twice()} ${h.Reflect.get(m, "n")}`);
