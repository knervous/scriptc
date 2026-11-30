// Untyped: a null prototype, and Symbol.toStringTag "Module"
export async function probe() {
  const m = await import("./dyn-namespace-lib/dep.js");
  return ["proto null " + (Object.getPrototypeOf(m) === null), "tag " + m[Symbol.toStringTag],
    "toString " + Object.prototype.toString.call(m), "no toString member " + (m.toString === undefined)];
}
