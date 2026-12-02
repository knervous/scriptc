// @native-only: the engine lane cannot marshal the class value its dyn keys walk reaches (fails the same without this fix)
// `new C()` in JavaScript where the constructor returns another object: an earlier instance of C, or a plain object
// that is no C at all. `new` answers that object, as JavaScript does.
import { run } from "./js-ctor-return-foreign-helper.js";
run((line: string) => console.log(line));
