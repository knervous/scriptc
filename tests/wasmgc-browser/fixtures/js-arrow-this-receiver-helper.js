// `this` read inside arrows of plain JavaScript functions called with a receiver (call, a method call, bind): the
// arrow sees the function's receiver wherever it runs, nested, as a callback, returned and called later; an async
// function reads it after an await; a class method called through call takes the given object.
function viaArrow() { const read = () => "arrow " + this.name; return read(); }
function nested() { const outer = () => { const inner = () => this.name; return "nested " + inner(); }; return outer(); }
function inCallback() { return [1, 2].map((n) => this.name + n).join(" "); }
function later() { return () => "later " + this.name; }
async function afterAwait() { await null; return "async " + this.name; }
const expression = function () { return (() => "expression " + this.name)(); };

export class Counter {
  constructor(start) { this.value = start; }
  read() { return (() => "class " + this.value)(); }
}

export async function run(log) {
  const t = { name: "t" };
  const o = { name: "o", viaArrow, nested, inCallback, later, afterAwait, expression };
  const cases = [
    { what: "call", f: () => viaArrow.call(t) }, { what: "method", f: () => o.viaArrow() }, { what: "bind", f: () => viaArrow.bind(t)() },
    { what: "nested", f: () => nested.call(t) }, { what: "callback", f: () => o.inCallback() }, { what: "later", f: () => later.call(t)() },
    { what: "expression", f: () => expression.call(t) }, { what: "class", f: () => Counter.prototype.read.call({ value: 7 }) },
  ];
  for (const c of cases) {
    try { log(c.what + ": " + c.f()); } catch (e) { log(c.what + " threw: " + e.message); }
  }
  try { log(await afterAwait.call(t)); } catch (e) { log("async threw: " + e.message); }
}

function outer() {
  function inner() { return (() => "inner " + this.name)(); }
  return inner.call({ name: "i" });
}
function twice(x) { return (() => this.name + ":" + (x + x))(); }
const holder = { name: "h", get label() { return (() => "getter " + this.name)(); } };

export async function more(log) {
  const t = { name: "t" };
  try { log(outer()); } catch (e) { log("inner threw: " + e.message); }
  try { log(twice.call(t, 2) + " " + twice.call(t, "s")); } catch (e) { log("instances threw: " + e.message); }
  try { log(holder.label); } catch (e) { log("getter threw: " + e.message); }
}
