// A compiled JavaScript class's instance constructed again through its `constructor` read off an untyped reference
// (`new o.constructor(v)` in a helper that takes any object), for a class and its subclass, and through `this`.
// @known-defect(native): `c.constructor === c2.constructor` is false for an instance `c` of the class and `c2 = new o.constructor(v)` made through `any` from it (the LLVM, native-any and production lanes answer true)
// @known-defect-expect: stdout: same false false false 5
import { run } from "./js-class-new-any-constructor-helper.js";
run((line: string) => console.log(line));
