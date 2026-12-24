// Untyped spreads: what `{ ...o }` and `f(...xs)` copy, in which order, and when user code runs.
const show = (o) => Reflect.ownKeys(o).map((k) => {
  const d = Object.getOwnPropertyDescriptor(o, k);
  return `${String(k)}=${"value" in d ? String(d.value) : "accessor"}${d.writable ? "w" : "-"}${d.enumerable ? "e" : "-"}${d.configurable ? "c" : "-"}`;
}).join(" ");

export function objects() {
  const out = [];
  const small = { a: 1, b: "two", c: null, d: undefined };
  out.push(show({ ...small }), show({ ...small, b: 3, e: 5 }), show({ z: 0, ...small, a: 9 }), show({ ...small, ...{ c: 7, q: 8 } }));
  // The copy is its own object: neither side sees the other's later writes.
  const copy = { ...small };
  copy.a = 100; small.f = 6; copy.g = 7;
  out.push(show(small), show(copy));
  // Integer keys come first in ascending order, whatever order they were written in.
  const mixed = { y: 1, 10: "ten", x: 2, 2: "two" };
  out.push(show({ ...mixed }), show({ 5: "five", ...mixed, 1: "one" }));
  // More properties than an object holds in itself, and more than a shared shape holds.
  for (const n of [5, 6, 12, 64, 65, 90]) {
    const big = {};
    for (let i = 0; i < n; i++) big["k" + i] = i;
    const c = { ...big, k3: "x", extra: n };
    delete big.k4;
    const after = { ...big };
    out.push(`${n}: ${Object.keys(c).length} ${c.k0} ${c.k3} ${c["k" + (n - 1)]} ${c.extra} ${Object.keys(after).length} ${"k4" in after} ${"k4" in c}`);
  }
  return out.join("\n");
}

export function attributes() {
  const out = [];
  const frozen = Object.freeze({ a: 1, b: 2 });
  const thawed = { ...frozen };
  thawed.a = 5;
  out.push(show(thawed), show(frozen));
  const hidden = { a: 1 };
  Object.defineProperty(hidden, "h", { value: 2 });
  Object.defineProperty(hidden, "r", { value: 3, enumerable: true });
  out.push(show({ ...hidden }), show({ h: 0, ...hidden }));
  // Getters run once each, in order, with the source as `this`, and their values are data properties of the copy.
  const log = [];
  const live = { n: 1, get twice() { log.push("twice"); this.n++; return this.n * 2; }, get last() { log.push("last"); return this.n; }, tail: 4 };
  out.push(show({ ...live }), log.join(), String(live.n));
  // A setter on the target's prototype is not called: a spread defines.
  const set = [];
  const proto = { set a(v) { set.push(v); } };
  const child = { __proto__: proto, ...{ a: 1 } };
  out.push(show(child), String(set.length), String(Object.getPrototypeOf(child) === proto));
  const own = { ["__proto__"]: 1, b: 2 };
  out.push(show({ ...own }), String(Object.getPrototypeOf({ ...own }) === Object.prototype));
  const s = Symbol("tag");
  const tagged = { a: 1, [s]: 2 };
  const copied = { ...tagged };
  out.push(show(copied), String(copied[s]));
  // Inherited properties are not copied.
  out.push(show({ ...Object.create({ inherited: 1 }, { own: { value: 2, enumerable: true } }) }));
  return out.join("\n");
}

class Point { constructor(x, y) { this.x = x; this.y = y; } get sum() { return this.x + this.y; } }
export function otherSources() {
  const out = [null, undefined, 0, 7, true, false, "ab", "", [1, , 3], new Point(1, 2), () => 1, /x/, new Map([[1, 2]]), 3n].map((v) => show({ k: 0, ...v }));
  const args = (function () { return { ...arguments }; })("p", "q");
  out.push(show(args));
  return out.join("\n");
}

// An object the page has seen: both sides keep working on the same object.
export function seenByPage(keep) {
  const o = { a: 1, b: { c: 2 } };
  keep(o);
  const c = { ...o, d: 3 };
  return `${show({ a: c.a, d: c.d })} ${c.b === o.b} ${keep(c) === c}`;
}

function count() { return `${arguments.length}:${Array.prototype.map.call(arguments, (v) => String(v)).join("|")}`; }
const rest = (a, b, ...more) => `${a},${b},[${more.map(String)}]`;
export function calls() {
  const out = [];
  const xs = [1, "b", null];
  out.push(count(...xs), count(0, ...xs), count(...xs, 9), count(...xs, ...xs, ...[]), count(...[]), rest(...xs), rest(...xs, 4, 5, ...[6, 7, 8]));
  // A hole reads as undefined, and is passed.
  const holes = [1, , 3];
  out.push(count(...holes), rest(...holes), String((function (a, b) { return b === undefined && arguments.length === 3; })(...holes)));
  const o = { k: 10, add(a, b) { return this.k + a + b; } };
  out.push(String(o.add(...[1, 2])), String(o["add"](...[3], 4)), String(Math.max(...[3, 9, 4])));
  // The arguments are read when the spread is reached.
  const grow = [1];
  out.push(count(...grow, grow.push(2), ...grow));
  function* gen() { yield 1; yield 2; }
  out.push(count(...new Set([1, 1, 2])), count(...new Map([[1, 2]])), count(...gen()), count(..."héy"), count(...new Uint8Array([7, 8])));
  for (const bad of [null, undefined, 5, {}]) try { out.push(count(...bad)); } catch (e) { out.push(e instanceof TypeError ? "TypeError" : String(e)); }
  return out.join("\n");
}

// The reducer shape: a new state from the old one, many times.
export function reducer(n) {
  let state = { count: 0, name: "s", list: [1], nested: { on: false } };
  const list = state.list;
  for (let i = 0; i < n; i++) state = { ...state, count: state.count + 1, nested: { ...state.nested, on: !state.nested.on } };
  return `${state.count} ${state.name} ${state.list === list} ${state.nested.on} ${Object.keys(state)}`;
}
