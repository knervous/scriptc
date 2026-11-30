// Untyped: `in` and hasOwnProperty
export async function probe() {
  const m = await import("./dyn-namespace-lib/dep.js");
  const has = Object.prototype.hasOwnProperty;
  return ["in " + ("twice" in m) + " " + ("count" in m) + " " + ("default" in m) + " " + ("nope" in m) + " " + ("toString" in m) + " " + (Symbol.toStringTag in m),
    "own " + has.call(m, "label") + " " + has.call(m, "nope") + " " + Object.hasOwn(m, "count")];
}
