// A spread copy made in untyped code (a typed compiled array) mutated at its front, as zod's schema setup does
// (`const checks = [...(def.checks ?? [])]; checks.unshift(inst)`).
export function run(def) {
  const out = [];
  const checks = [...(def.checks ?? [])];
  out.push(checks.unshift("first"), checks.join(","));
  out.push(checks.unshift("a", "b"), checks.join(","));
  out.push(checks.unshift(), checks.join(","));
  out.push(checks.shift(), checks.length, checks.join(","));
  const empty = [...(def.none ?? [])];
  out.push(String(empty.shift()), empty.length, empty.unshift(1, 2, 3), empty.join(","));
  while (empty.length) out.push(empty.shift());
  return out.join(" | ");
}
