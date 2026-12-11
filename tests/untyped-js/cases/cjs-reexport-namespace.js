// A namespace import of a CommonJS package whose entry's whole export is a require of its build
// (`module.exports = require("./cjs/lib.production.js")`, React's entry once its NODE_ENV switch folds), read by a
// computed key (`React[" useInsertionEffect ".trim()]`, as Radix reads React's newer hooks) and passed on as a value:
// the entry's exports are its build's exports object.
import * as Lib from "cjsreexport";

const effect = Lib[" useEffectEvent ".trim().toString()];
const missing = Lib[" useNothing ".trim()];
function read(ns, key) {
  return ns[key];
}
console.log(typeof effect, typeof missing, effect(20));
const key = "version";
console.log(Lib[key], Lib.version);
console.log(read(Lib, "version"), typeof read(Lib, "useEffectEvent"));
