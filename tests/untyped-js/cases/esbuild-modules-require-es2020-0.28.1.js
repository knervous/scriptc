// @ts-nocheck
// esbuild 0.28.1 (format esm, platform node, target es2020, bundled) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// tests/untyped-js/esbuild-helpers/sources/modules/cjs-lib.cjs
var require_cjs_lib = __commonJS({
  "tests/untyped-js/esbuild-helpers/sources/modules/cjs-lib.cjs"(exports, module) {
    exports.named = "named from cjs";
    module.exports.later = () => exports.named + " later";
  }
});

// tests/untyped-js/esbuild-helpers/sources/modules/uses-node.cjs
var require_uses_node = __commonJS({
  "tests/untyped-js/esbuild-helpers/sources/modules/uses-node.cjs"(exports) {
    exports.sepOf = () => __require("node:path").sep;
  }
});

// tests/untyped-js/esbuild-helpers/sources/modules/entry.js
var import_cjs_lib = __toESM(require_cjs_lib());

// tests/untyped-js/esbuild-helpers/sources/modules/esm-lib.js
var esm_lib_exports = {};
__export(esm_lib_exports, {
  default: () => esm_lib_default,
  helper: () => helper,
  value: () => value
});
var value = 42;
function helper() {
  return "helper";
}
function esm_lib_default() {
  return "default " + value;
}

// tests/untyped-js/esbuild-helpers/sources/modules/entry.js
var import_uses_node = __toESM(require_uses_node());
console.log(typeof import_cjs_lib.default, import_cjs_lib.default.named, import_cjs_lib.named, import_cjs_lib.default.later(), Object.keys(import_cjs_lib.default).sort().join(","));
console.log(Object.keys(esm_lib_exports).sort().join(","), value, esm_lib_default(), String(esm_lib_exports[Symbol.toStringTag]));
try {
  console.log("sep", (0, import_uses_node.sepOf)());
} catch (e) {
  console.log("require:", e.message);
}
var export_named = import_cjs_lib.named;
export {
  helper,
  export_named as named,
  value
};
