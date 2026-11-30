// Untyped: `instanceof RegExp` on a literal, one `new RegExp` made, one structuredClone made, one typed code passed
// in, and values that are not regexes.
function isRegex(x) { return x instanceof RegExp; }
export function probe(typedRe) {
  const lit = /a+/g;
  const made = new RegExp("b", "i");
  const cloned = structuredClone(/c/y);
  const fake = { source: "x", flags: "", exec() { return null; } };
  const out = [lit instanceof RegExp, made instanceof RegExp, cloned instanceof RegExp, typedRe instanceof RegExp, fake instanceof RegExp];
  // @ts-ignore: the checker refuses a primitive on the left of instanceof; JavaScript answers false
  out.push("a" instanceof RegExp);
  // @ts-ignore: as above, for null
  out.push(null instanceof RegExp);
  out.push([lit][0] instanceof RegExp);
  // An operand nothing types (a parameter given every kind of value): the run-time test.
  const values = [lit, made, cloned, typedRe, fake, "a", 1, null, undefined, [lit], isRegex];
  return out.join(" ") + " | " + values.map(isRegex).join(" ");
}
