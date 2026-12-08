// A field a JavaScript class starts as a number holds any value that a later write gives it.
// @known-defect(engine,native,native-any): the field gets the checker's inferred type, number, and an untyped write of another kind is refused at run time
// @known-defect-expect: run: exit:1 expected number
import { Dial } from "./js-number-field-other-kind-helper.js";

const dial: any = new Dial();
console.log(dial.turn(4), dial.add(1));
console.log(dial.turn("north"), dial.add("-east"));
console.log(dial.turn(null), dial.turn(undefined));
