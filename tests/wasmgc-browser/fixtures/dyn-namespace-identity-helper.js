// Untyped: the same namespace from every import is the same object
export async function probe() {
  const m = await import("./dyn-namespace-lib/dep.js");
  const again = await import("./dyn-namespace-lib/dep.js");
  const held = [m][0];
  return ["same " + (m === again) + " " + (held === again) + " " + Object.is(m, again)];
}
