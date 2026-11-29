// Untyped method calls of names no class declares while a class has prototype data, over receivers of every kind:
// instances (which find the method in their property bag), plain objects, compiled and page arrays, a page object,
// strings, numbers, a Map, a function, and nullish values.
class Meter { constructor(n) { this.n = n; } }
Meter.prototype.scale = function (x) { return x * this.n; };
class Gauge extends Meter {}
const call = {
  scale: (o, x) => o.scale(x),
  join: (o) => o.join("-"),
  upper: (o) => o.toUpperCase(),
  fixed: (o) => o.toFixed(2),
  get: (o) => o.get("k"),
  apply: (o) => o.call(null, 4),
};
// (A builtin method name on a receiver without it names the error's callee as `o[k]` here, not `o.join`: only the
// error's name is compared for those.)
const attempt = (f, message = true) => { try { return String(f()); } catch (e) { return message ? e.name + ": " + e.message : e.name; } };
export function run(make, makeArray) {
  const page = make(), pageArray = makeArray();
  page.scale = function (x) { return x + this.n; };
  const g = new Gauge(3), out = [];
  for (const o of [new Meter(2), g, { n: 10, scale(x) { return x - this.n; } }, page]) out.push(attempt(() => call.scale(o, 5)));
  g.scale = (x) => "own" + x;
  out.push(attempt(() => call.scale(g, 6)), attempt(() => call.scale([1], 1)), attempt(() => call.scale(null, 1)), attempt(() => call.scale(undefined, 1)));
  for (const o of [[1, 2, 3], pageArray, "ab"]) out.push(attempt(() => call.join(o), false));
  for (const o of ["abc", 7, page]) out.push(attempt(() => call.upper(o)));
  for (const o of [1.005, 2, "x"]) out.push(attempt(() => call.fixed(o), false));
  for (const o of [new Map([["k", "v"]]), page]) out.push(attempt(() => call.get(o), false));
  for (const o of [(a) => a * 2, function () { return this; }, page]) out.push(attempt(() => call.apply(o), false));
  return out.join("\n");
}
