// A key two constructor structs hold in fields of different kinds (an int field, an any field), read by comparisons
// with numbers: the int field's arm, then the other constructor's arm inline, then the dispatcher for anything else (a
// plain object, a converted object, a value the int field could not hold). Every read must answer as JavaScript does.
// @native-any-only: constructor structs are a native-dyn representation, and the helper is untyped JavaScript
import { classify, clean, converted } from "./js-ctor-mixed-kind-key-helper.js";
for (let r = 0; r < 3; r++) console.log(classify(clean()));
console.log(classify(converted()));
console.log(classify(clean()));
