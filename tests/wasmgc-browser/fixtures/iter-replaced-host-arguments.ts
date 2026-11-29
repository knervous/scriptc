// The page's array iteration protocol does not reach a call's own argument list: console.log prints its
// arguments in order whatever Array.prototype[Symbol.iterator] is.
import { replaceWithBackwards, restore, takeOpens } from "./iter-replaced-typed-pattern-helper.js";
console.log("one", 2, 3);
replaceWithBackwards();
console.log("one", 2, 3);
restore();
console.log("opened", takeOpens());
