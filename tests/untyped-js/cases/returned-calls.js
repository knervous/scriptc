// @ts-nocheck
// `return f(x)`: an exception passes through functions that return a call as it is, from typed and untyped callees, and recursion without an end still runs out of stack.
const log = (...a) => console.log(a.map(String).join(" "));
class Node1 {
  constructor(v) { this.v = v; this.next = null; }
  get bad() { return this.fail("getter"); }
  fail(why) { throw new Error(why + " " + this.v); }
  pass(n) { return n === 0 ? this.fail("pass") : this.pass(n - 1); }
  word(n) { return n === 0 ? "end " + this.v : this.word(n - 1); }
  self() { return this.self(); }
  get loop() { return this.loop; }
}
const id = (x) => x;
function tell(f) { try { log("value", f()); } catch (e) { log(e instanceof RangeError ? "RangeError" : String(e)); } }
function inner(o, n) { const held = [o, n]; return last(o, held.length); }
function last(o, n) { if (n === 2) return o.fail("last"); return n; }
function num(o) { return half(o) + 1; }
function half(o) { if (!o) throw new TypeError("no number"); return count(o); }
function count(o) { return o.length; }
function even(n) { return odd(n + 1); }
function odd(n) { return even(n + 1); }
function viaFinally(o) { try { return last(o, 2); } finally { log("finally"); } }
function caught(o) { try { return last(o, 2); } catch (e) { return last(o, e.message.length); } }
const a = id(new Node1("a"));
tell(() => a.bad); tell(() => a.pass(3)); tell(() => a.word(3)); tell(() => inner(a, "x")); tell(() => num("four")); tell(() => num(null));
tell(() => viaFinally(a)); tell(() => caught(a)); tell(() => a.self()); tell(() => a.loop); tell(() => even(0));
function* gen(o) { yield 1; return last(o, 2); }
tell(() => [...gen(a)].length);
async function later(o) { return last(o, 2); }
later(a).catch((e) => log("rejected", e.message)).then(() => later(null)).catch((e) => log(e instanceof TypeError));
