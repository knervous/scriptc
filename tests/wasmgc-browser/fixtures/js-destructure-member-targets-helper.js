// Vue's renderer (runtime-core mountStaticNode): `[n2.el, n2.anchor] = hostInsertStaticContent(...)`, a destructuring
// assignment whose targets are properties of an object.
function insertStatic(content, before) {
  return [`first:${content}`, `last:${before ?? "end"}`];
}
export function run() {
  const n1 = { el: null, anchor: null }, n2 = { el: null, anchor: null, children: "abc" };
  [n2.el, n2.anchor] = insertStatic(n2.children, n1.anchor);
  const slots = { 0: "x" };
  let i = 1;
  [slots[i], slots[i + 1]] = ["y", "z"];
  return `${n2.el} ${n2.anchor} ${slots[0]}${slots[1]}${slots[2]}`;
}
