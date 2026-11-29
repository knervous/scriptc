// Calls through bindings that always hold one closure literal (dyn-known-closure-call.ts).
export function proxy(start) {
  let value = start;
  let seen = -1;
  const sync = () => { if (seen !== value) seen = value; };
  const apply = (x, y, z) => { value = x + (y ?? 0) * 10 + (z === undefined ? 0 : z) * 100; sync(); return value; };
  return {
    get v() { sync(); return value; },
    set v(x) { sync(); apply(x); },
    many(a, b) { return apply(a, b, 3, 4, 5); },
    few() { return apply(7); },
  };
}

export function tdz() {
  const call = () => early();
  try { call(); } catch (e) { console.log("tdz:", e instanceof ReferenceError, e.message); }
  const early = () => "late";
  return early();
}

export function hoisted(n) {
  return twice(n);
  function twice(k) { return k <= 0 ? "done" : `${k},${twice(k - 1)}`; }
}

export function restAndArguments() {
  const rest = (a, ...more) => `${a}|${more.join(",")}`;
  const args = function () { return arguments.length; };
  const deflt = (a, b = "B") => `${a}${b}`;
  return [rest(1, 2, 3), rest(1), args(1, 2, 3), args(), deflt("A"), deflt("A", undefined), deflt("A", "x")].join(" ");
}

export function twoSites(flag) {
  const pick = flag ? () => "first" : () => "second";
  const run = () => pick();
  return run();
}

export function nested() {
  const inner = (x) => x * 2;
  const middle = (x) => { const deep = () => inner(x) + 1; return deep(); };
  return middle(20);
}

export function sideEffects() {
  const order = [];
  const f = (a, b) => { order.push(`call ${a} ${b}`); return order.length; };
  const g = () => f((order.push("arg0"), 0), (order.push("arg1"), 1), (order.push("arg2"), 2));
  g();
  return order.join(",");
}

export function throwsThrough() {
  const boom = () => { throw new TypeError("boom"); };
  const call = () => boom();
  try { call(); } catch (e) { return `${e.name}: ${e.message}`; }
  return "no throw";
}
