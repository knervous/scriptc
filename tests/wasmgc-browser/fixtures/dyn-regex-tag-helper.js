// Untyped: the RegExp tag Object.prototype.toString reports, and a regex's string form, for a literal and a cloned regex.
export function probe() {
  const toTag = Object.prototype.toString;
  const cloned = structuredClone(/b/y);
  return [toTag.call(/a/g), toTag.call(cloned), toTag.call({ source: "a" }), String(/c/i), "" + cloned].join(" ");
}
