// @native-only: the engine lane cannot pass a compiled class value to untyped code (marshalling classval)
// Untyped reads of own properties that JavaScript constructors define with Object.defineProperty / defineProperties,
// across classes with different property records, a class holding the same name as a field, a plain object and an
// inherited value; then a write to a read-only one, a writable one, a delete and a redefinition.
import { Part, Bolt, Gear, Tag, Loose, readAll, sum, change } from "./js-class-defined-props-helper.js";
const list: object[] = [new Part("p"), new Bolt("b", 3), new Gear("g"), new Tag(40), new Loose(), { serial: 50, origin: "plain", extent: [9], teeth: 1 }];
console.log(readAll(list));
console.log(sum(list, 200));
console.log(change(list));
console.log(readAll(list));
console.log(sum(list, 3));
