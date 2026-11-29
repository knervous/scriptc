// A queue whose constructor keeps the function it is given in a field and calls it as `this.sink(…)` on each push.
class Queue {
  items;
  sink;
  constructor(sink) { this.items = []; this.sink = sink; }
  push(item) { this.items.push(item); return this.sink(item, this.items.length); }
  drain() { const n = this.items.length; this.items.length = 0; return this.sink(); }
}
function pair(trace) {
  let seen = 0;
  const sink = (item, size) => { seen++; trace.push(`${item}@${size}#${seen}`); return seen; };
  return { left: new Queue(sink), right: new Queue(sink), seen: () => seen };
}
export function run(print) {
  const trace = [];
  const p = pair(trace), q = pair(trace);
  print(`${p.left.push("a")} ${p.right.push("b")} ${p.left.push("c")} ${q.left.push("d")} ${p.seen()} ${q.seen()}`);
  print(`drain ${p.left.drain()} ${trace.join(" ")}`);
  // A different function, one reading its receiver and arguments, a replaced field, a non-function and none.
  const other = new Queue((item) => `other ${item}`);
  print(other.push("e"));
  const self = new Queue(function (item) { return `self ${this === self} ${item} ${arguments.length}`; });
  print(self.push("f"));
  p.left.sink = (item) => `replaced ${item}`;
  print(p.left.push("g"));
  const broken = new Queue(42);
  try { broken.push("h"); } catch (e) { print(`${e instanceof TypeError} ${/ is not a function$/.test(e.message)}`); }
  const missing = new Queue();
  try { missing.drain(); } catch (e) { print(`${e instanceof TypeError} ${/ is not a function$/.test(e.message)}`); }
  q.right["sink"] = q.left.sink;
  print(`${q.right.push("i")} ${q.seen()}`);
}
