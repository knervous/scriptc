// @native-only: the engine lane refuses adding an own property to a compiled class instance
// Untyped calls of a hook several classes declare consult the instance for an own function of that name first:
// instances given one call it, others their class's method, before and after the overrides.
import { A, B, C, D, E, F, callAll, override } from "./js-class-method-overrides-helper.js";
const list: unknown[] = [new A(), new B(), new C(), new D(), new E(), new F(), new A()];
console.log(callAll(list));
override(list[1], "b"); override(list[5], "f");
console.log(callAll(list));
override(list[0], "a");
console.log(callAll(list), callAll([new F(), new B()]));
