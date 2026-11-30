// @native-only: engine dyn cannot marshal the class value its key dispatcher reads
// JavaScript class fields that hold numbers most of the time and anything else some of the time (fields declared
// without an initializer and assigned from constructor parameters). Numbers the compiler holds unboxed (a method's number parameter, Math results, literals) and
// untyped values (strings, undefined, null, booleans, BigInt, objects with valueOf) are written in turn, and every
// read (through a getter, a method, arithmetic, comparisons and untyped code) answers what JavaScript answers.
import { Dial, Fixed, compoundWrites, mixedWrites, transitions, specialNumbers, valueOfCalls } from "./dyn-class-number-shadow-writes-helper.js";
const out = (line: string) => console.log(line);
const d = new Dial(1, 2, 0);
d.turn(0.25, 4);
out(`${d.a} ${d.b} ${d.total()} ${d.count}`);
d.turn(3, -1.5);
out(`${d.a} ${d.b} ${d.total()} ${d.count}`);
specialNumbers(out);
mixedWrites(out);
compoundWrites(out);
transitions(out);
out(`${new Fixed(1.5, -4).area()}`);
d.turn(2, 3).grow(1);
out(`${d.a} ${d.b} ${d.count}`);
valueOfCalls(out);
