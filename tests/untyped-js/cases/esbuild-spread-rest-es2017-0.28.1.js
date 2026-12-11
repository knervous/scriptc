// @ts-nocheck
// esbuild 0.28.1 (format esm, platform node, target es2017) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.
var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a2, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a2, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a2, prop, b[prop]);
    }
  return a2;
};
var __spreadProps = (a2, b) => __defProps(a2, __getOwnPropDescs(b));
var __objRest = (source, exclude) => {
  var target = {};
  for (var prop in source)
    if (__hasOwnProp.call(source, prop) && exclude.indexOf(prop) < 0)
      target[prop] = source[prop];
  if (source != null && __getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(source)) {
      if (exclude.indexOf(prop) < 0 && __propIsEnum.call(source, prop))
        target[prop] = source[prop];
    }
  return target;
};
const base = { a: 1, b: 2, get c() {
  return 3;
} };
const extra = __spreadProps(__spreadValues({}, base), { d: 4, a: 9 });
const _a = extra, { a } = _a, rest = __objRest(_a, ["a"]);
function opts(_b = {}) {
  var _c = _b, { x = 1 } = _c, others = __objRest(_c, ["x"]);
  return [x, Object.keys(others).join("")];
}
console.log(JSON.stringify(extra), a, JSON.stringify(rest), opts({ y: 2, z: 3 }).join("|"), opts().join("|"), 2 ** 10, Object.getOwnPropertyDescriptor(extra, "c").value);
const sym = /* @__PURE__ */ Symbol("s");
const withSym = __spreadValues({ [sym]: 1 }, { [sym]: 2, k: 1 });
console.log(withSym[sym], Object.getOwnPropertySymbols(withSym).length);
