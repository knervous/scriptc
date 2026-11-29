// Untyped calls through a binding that always holds one closure literal (`const sync = () => …; sync()`) call that
// function directly: arguments, TDZ errors, rest and `arguments` tails, defaults, recursion, a binding with
// two possible closures, nested captures, evaluation order and a throw through the call all behave as JavaScript's.
import { hoisted, nested, proxy, restAndArguments, sideEffects, tdz, throwsThrough, twoSites } from "./dyn-known-closure-call-helper.js";

const p = proxy(1);
console.log(p.v);
p.v = 5;
console.log(p.v, p.many(1, 2), p.few());
console.log(tdz());
console.log(hoisted(3));
console.log(restAndArguments());
console.log(twoSites(true), twoSites(false));
console.log(nested());
console.log(sideEffects());
console.log(throwsThrough());
