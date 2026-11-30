// Untyped: a dynamic import's namespace held in a local, then a member call through it.
export async function twiceLater(x) {
  const m = await import("./dyn-namespace-lib/dep.js");
  return m.twice(x);
}
