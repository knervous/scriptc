// Builtin functions used as values (lodash's `_.overSome([Boolean, isFinite])`): in a browser JavaScript source they
// are the page's own functions, callable and identical to the global.
export function run() {
  const out = [];
  const preds = [Boolean, isFinite, isNaN];
  out.push([1, "1", NaN, null, Infinity].map((v) => preds.map((p) => (p(v) ? 1 : 0)).join("")).join(" "));
  const pick = (f, x) => f(x);
  out.push(pick(parseInt, "42px"), pick(parseFloat, "3.5e1x"));
  out.push(typeof isFinite, isFinite === globalThis.isFinite, [0, 2, Infinity].filter(isFinite).length);
  return out.join(",");
}
