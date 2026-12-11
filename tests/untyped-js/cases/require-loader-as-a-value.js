// @ts-nocheck
// A createRequire loader used as a value, as esbuild's `__require` shim uses it: `typeof require`, the loader passed on and
// called through `apply`, a builtin it requires by name answered as that module's exports object, and a specifier nothing
// resolves throwing Node's MODULE_NOT_FOUND.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const shim = ((x) => typeof require !== "undefined" ? require : x)(null);
function load(name) { if (typeof require !== "undefined") return require.apply(this, arguments); throw Error("no " + name); }
console.log(typeof require, typeof shim, shim("node:path").sep, load("node:path").basename("/a/b.txt"), load("node:os") === require("node:os"));
try { shim("./definitely-missing-module.cjs"); } catch (e) { console.log("missing:", e.code, e.message.split("\n")[0]); }
