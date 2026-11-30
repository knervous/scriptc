// Untyped: regexes handed to the page (a property of globalThis) and read back keep their identity, compared through
// untyped code (an untyped function's parameters).
function same(a, b) { return a === b; }
function viaPage(v) { globalThis.__dynRegexHeld = v; return globalThis.__dynRegexHeld; }
export function probe(typedRe) {
  const cloned = structuredClone(/z/g);
  const lit = /k/;
  const backCloned = viaPage(cloned), backLit = viaPage(lit), backTyped = viaPage(typedRe);
  return [same(backCloned, cloned), same(backLit, lit), same(backTyped, typedRe), same(Object.is(backCloned, cloned), true),
    same([cloned][0], backCloned), same(backLit, cloned), backCloned instanceof RegExp, backLit.test("k"), backCloned.source + backCloned.flags].join(" ");
}
