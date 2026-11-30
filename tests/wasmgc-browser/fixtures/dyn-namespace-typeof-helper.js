// Untyped: typeof is "object"
export async function probe() {
  const m = await import("./dyn-namespace-lib/dep.js");
  return ["typeof " + typeof m + " " + typeof m.twice + " " + typeof m.label + " " + typeof m.count];
}
