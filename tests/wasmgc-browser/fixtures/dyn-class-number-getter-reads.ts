// @native-only: engine dyn cannot marshal the class value its key dispatcher reads
// Getters of a JavaScript class that return a field (`get x() { return this._x; }`), read in arithmetic, comparisons
// and number conversions while the field holds a number, a string, undefined, null or an object with valueOf, and on
// an instance that also carries an expando property.
import { Knob, run } from "./dyn-class-number-getter-reads-helper.js";
const k = new Knob(1, 2);
k.move(0.5, 4);
console.log(`${k.sum()} ${k.near(0.5)} ${k.scaled()}`);
run((line: string) => console.log(line));
