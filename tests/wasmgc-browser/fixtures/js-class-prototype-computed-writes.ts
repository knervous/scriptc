// @known-defect(engine): engine dyn has no lowering of dyn.assignPrototype (Object.defineProperties onto a class prototype): the program stops there; seen before the guard change
// Members written onto a class's prototype by computed name: the replaced
// ones run their replacements, the others their own bodies, and a member named only at run time is replaced too
// (frontend/lowering/redefined-members.ts: the guard reads the view's own entry, dyn.ownMember).
import { run } from "./js-class-prototype-computed-writes-helper.js";
const name = ["current", "Mode"].join("");
run((line: string) => console.log(line), name);
