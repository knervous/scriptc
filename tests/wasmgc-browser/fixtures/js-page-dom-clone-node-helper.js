// The untyped half of js-page-dom-clone-node.ts: the same cloneNode calls from untyped code ($dyn.invoke.cloneNode.<n>).
export function untyped(page) {
  const t = page.tree, out = [];
  out.push(page.describe(t.cloneNode(true)), page.describe(t.cloneNode(false)), page.describe(t.cloneNode()));
  out.push(JSON.stringify(page.own.cloneNode(0)));
  try { page.missing.cloneNode(true); out.push("no error"); } catch (e) { out.push(e.name); }
  return out.join(" ");
}
