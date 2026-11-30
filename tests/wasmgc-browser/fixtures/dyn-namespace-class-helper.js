// Untyped: a namespace whose module exports a class, held in a local: the class through it.
export async function probe() {
  const m = await import("./dyn-namespace-lib/shapes.js");
  return ["class " + typeof m.Box + " " + new m.Box(3).v + " " + (m.Box === (await import("./dyn-namespace-lib/shapes.js")).Box) + " unit " + m.unit];
}
