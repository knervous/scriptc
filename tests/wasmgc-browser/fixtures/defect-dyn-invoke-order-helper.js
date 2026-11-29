// An untyped method call's steps (defect-dyn-invoke-order.ts).
export function stepOrder() {
  const seen = [];
  const box = { probe() { return "original"; } };
  const arg = () => { seen.push("arg"); box["pro" + "be"] = () => "replaced"; return 1; };
  const first = box.probe(arg());
  return `${seen.join(",")} ${first} ${box.probe()}`;
}

export function primitiveName() {
  const holder = "text";
  try { return String(holder.probe(1)); } catch (e) { return `${e.constructor.name}: ${e.message}`; }
}
