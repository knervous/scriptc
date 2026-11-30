// @native-only: engine dyn cannot marshal the class value its key dispatcher reads
// JavaScript class fields whose type the checker infers as number (a numeric initializer, or a constructor that
// assigns a number) store whatever untyped code writes: a string, undefined, null, a boolean, a BigInt or an object,
// written between numeric updates, reads back as that value (through the field, a getter, JSON and strict equality),
// and the class's own arithmetic on its fields coerces as JavaScript's does.
import { Meter, run } from "./dyn-class-number-field-untyped-writes-helper.js";
const m = new Meter(2);
m.add(0.5);
m.add(1.25);
console.log(`${m.level} ${m.ticks} ${m.scale} ${m.report()}`);
run((line: string) => console.log(line));
