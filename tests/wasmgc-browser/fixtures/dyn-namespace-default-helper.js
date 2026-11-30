// Untyped: the default export as `m.default`
export async function probe() {
  const m = await import("./dyn-namespace-lib/dep.js");
  return ["default " + typeof m.default + " " + m.default("ns") + " " + ("default" in m)];
}
