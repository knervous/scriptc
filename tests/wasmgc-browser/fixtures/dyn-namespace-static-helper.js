// Untyped: a static namespace import held in a variable, stored in an object and passed to a function.
import * as dep from "./dyn-namespace-lib/dep.js";
function use(ns, x) { return ns.twice(x) + ns.label.length; }
export function heldStatic(x) {
  const held = dep;
  const box = { ns: held };
  return use(box.ns, x);
}
