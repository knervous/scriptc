// A createRequire loader under another name (`const requireLayer = createRequire(import.meta.url)`, as a generated
// scaffold loads a CommonJS preload) runs the module it names where it is called, inside a function too, once.
// Before: the module was in the program but outside the module order, and the call ran nothing.
import { createRequire } from "node:module";
const requireLayer = createRequire(import.meta.url);
console.log("before");
const load = async () => { requireLayer("./support/alias-target.cjs"); };
await load();
console.log("between");
requireLayer("./support/alias-target.cjs");
console.log("after");
