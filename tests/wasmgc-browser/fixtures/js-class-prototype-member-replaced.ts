// A class's compiled members replaced on its prototype, as legacy code does: `C.prototype[name] = f` by computed key (a
// mixin loop, a name built at run time) and `Object.defineProperty(C.prototype, "size", { get, set })` by literal key.
// Both were refused (SC1090); they now replace the members in the prototype the program runs
// (frontend/lowering/class-prototypes.ts).
import { run } from "./js-class-prototype-member-replaced-helper.js";
run((line: string) => console.log(line));
