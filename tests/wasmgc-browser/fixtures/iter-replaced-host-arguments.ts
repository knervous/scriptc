// @known-defect(engine, native, native-any): console.log's arguments print last to first after the page replaces Array.prototype[Symbol.iterator] (the host's log.end calls sink(...values), which spreads its own argument list through the page's protocol)
// @known-defect-expect: stdout: 3 2 one
// The page's array iteration protocol does not reach a call's own argument list: console.log prints its
// arguments in order whatever Array.prototype[Symbol.iterator] is.
import { replaceWithBackwards, restore, takeOpens } from "./iter-replaced-typed-pattern-helper.js";
console.log("one", 2, 3);
replaceWithBackwards();
console.log("one", 2, 3);
restore();
console.log("opened", takeOpens());
