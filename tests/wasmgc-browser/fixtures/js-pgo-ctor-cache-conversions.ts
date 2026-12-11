// With a project-gen run (pgo/js-pgo-ctor-cache-conversions.train.mjs, make-fixture-run.mjs) guarding each access:
// constructor-struct receiver caches (applyReceiverCaches): a hit tests the cache alone, and a constructor's clean flag
// is read once after each call that may convert. Here user code the loop does not call by name converts the cached
// object between two reads of its fields: a getter, a setter, valueOf / toString / Symbol.toPrimitive run by `+`, `<`, a
// template literal and a computed key, an iterator in for-of and in spread, Array.prototype.forEach and sort's
// comparator, JSON.stringify's replacer and toJSON, a converting call that throws, a Proxy trap, an awaited function
// and a microtask. Every read after the conversion must see the converted object, as JavaScript does.
// @options: {"profile": "pgo/js-pgo-ctor-cache-conversions"}
// @native-any-only: constructor structs are a native-dyn representation, and the scenarios are untyped JavaScript
// @hits(native-any): ^\$hit\.ctor\.cached$
import { SYNC, ASYNC } from "./js-ctor-cache-conversions-helper.js";
for (const [name, f] of SYNC as [string, () => string][]) console.log(name, f());
for (const [name, f] of ASYNC as [string, () => Promise<string>][]) console.log(name, await f());
