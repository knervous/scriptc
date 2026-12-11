// A JavaScript class's methods and accessors store into properties the class never declares (a setter's `this._x = v`,
// a method's `this.count = 0`): the instance takes them as own properties, in creation order after its constructor's,
// readable named and through an untyped key, deletable, and seen by Object.keys, `in` and JSON.stringify.
import { run } from "./js-class-undeclared-properties-helper.js";
run((line: string) => console.log(line));
