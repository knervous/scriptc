// @native-only: engine dyn has no class declared inside a function body as a value
// A JavaScript function's own `const` bound to `new C(…)` of a JavaScript class: member reads, calls and writes on
// it, spread, Object.keys, JSON.stringify, identity, instanceof, typeof, capture by a closure, expandos, a replaced
// method, passing it on, and a class whose checker type has an unmappable member behave as JavaScript's.
import { addedMembers, capturedLocal, handedOn, ownUses, unmappedMember } from "./dyn-class-typed-locals-helper.js";

console.log(ownUses());
console.log(capturedLocal());
console.log(addedMembers());
console.log(handedOn());
console.log(unmappedMember());
