// typeof of a CommonJS module's wrapper bindings (require, module, exports, __filename, __dirname) is the module's, as
// Node's wrapper defines them: function, object, object, string, string. An ES module has none of them. Before, a native
// build asked the host for globals of those names: "undefined" for require, exports and __dirname in a CommonJS module.
import { createRequire } from "node:module";
const load = createRequire(import.meta.url);
load("./support/wrapper-typeof.cjs");
console.log("in an ES module:", typeof require, typeof module, typeof exports, typeof __filename, typeof __dirname);
