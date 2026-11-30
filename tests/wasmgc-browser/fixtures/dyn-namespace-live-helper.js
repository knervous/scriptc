// Untyped: live bindings (a read after the exporter reassigns its `let` sees the new value)
export async function probe() {
  const m = await import("./dyn-namespace-lib/dep.js");
  const before = m.count;
  m.bump();
  const read = m.count;
  m.bump();
  return ["count " + before + " " + read + " " + m.count, "bump returns " + m.bump() + ", count " + m.count];
}
