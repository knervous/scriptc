// @native-only: engine dyn has no Object.create over an untyped prototype
// Untyped method calls on objects that literals build (`{ tally(n) { … } }`, the defineProperty form a literal with
// accessors lowers to): when the program's literals store one closure function under a name, the call goes to it
// directly behind a check that the member is that function's closure. Receivers it is not (null, undefined,
// a number, an object without the member, a replaced member, a non-function), `this`, inheritance through
// Object.create, argument counts and throws behave as JavaScript's.
import { Ledger, inherited, nonFunctionMember, receivers, reroute, tallyOf } from "./dyn-literal-method-calls-helper.js";

const a: any = tallyOf(2);
console.log(a.tally(3), a.tally(), a.tally(1, 2, 3), a.value);
console.log(a.rewind().tally(4), a.whoAmI("a"));
const b: any = tallyOf(10);
reroute(b, "ta" + "lly", (n: number) => -n);
console.log(b.tally(5), a.tally(1));
console.log(inherited(a), a.value);
for (let k = 0; k < 4; k++) console.log(receivers(k));
console.log(nonFunctionMember());
try { a.explode("input"); } catch (e) { console.log((e as Error).name, (e as Error).message); }
const ledger: any = new Ledger(7);
console.log(ledger.entries());
const pick = (flag: boolean): any => flag ? a : new Ledger(3);
console.log(pick(true).tally(2), pick(false).entries());
