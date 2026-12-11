// A bundle: an ESM entry importing a CommonJS module (default and named), an ES module (namespace, default, star
// re-export), and a CommonJS module that requires a Node built-in when called.
import lib, { named } from "./cjs-lib.cjs";
import * as ns from "./esm-lib.js";
import def from "./esm-lib.js";
import { sepOf } from "./uses-node.cjs";
export { named };
export * from "./esm-lib.js";
console.log(typeof lib, lib.named, named, lib.later(), Object.keys(lib).sort().join(","));
console.log(Object.keys(ns).sort().join(","), ns.value, def(), String(ns[Symbol.toStringTag]));
try { console.log("sep", sepOf()); } catch (e) { console.log("require:", e.message); }
