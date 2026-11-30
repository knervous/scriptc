// @known-defect(engine,native,native-any): assigning a JavaScript class's method on one instance through a reference nothing types (`o.glow = f`) throws a TypeError (native: "assigning 'glow', a method of a compiled Lamp instance, through an untyped reference is not supported yet"); JavaScript makes it the instance's own property, which calls of the name on that instance then run.
// @known-defect-expect: stdout: replace threw TypeError
// A JavaScript class's method replaced on one instance through an untyped reference (`o.glow = function`), then called.
import { run } from "./known-dyn-class-method-assign-untyped-helper.js";
console.log(run());
