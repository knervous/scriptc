// @ts-nocheck
// What a message carries: shared references, cycles, instances, typed arrays, and lists as this side's own arrays.
const id = (x) => x;
class Part { constructor(n) { this.n = n; this.next = null; } get twice() { return this.n * 2; } method() {} }
const worker = new Worker(new URL("../message-worker.js", import.meta.url), { type: "module", name: "messages" });
const show = (tag, e) => {
  const d = e.data, kind = (x) => [x instanceof Uint8Array, x instanceof Float64Array, x instanceof Map, x instanceof Set, x instanceof Date, x instanceof ArrayBuffer].indexOf(true);
  const out = [];
  if (d.shared) out.push(`shared ${d.shared[0] === d.shared[1]} ${d.shared[0].inner === d.inner} ${e.data === e.data}`);
  if (d.cycle) out.push(`cycle ${d.cycle.self === d.cycle} ${d.cycle.list[0] === d.cycle.list}`);
  if (d.part) out.push(`part ${d.part instanceof Part} ${JSON.stringify(d.part)} ${d.part.twice} ${d.part.method}`);
  if (d.bytes) out.push(`bytes ${kind(d.bytes)} ${[...d.bytes]} ${kind(d.floats)} ${[...d.floats]}`);
  if (d.lines) { d.lines.splice(1, 1, "x", "y"); d.lines.push("end"); out.push(`lines ${d.lines.length} ${d.lines.join()} ${Array.isArray(d.lines)} ${d.lines.map((l) => l.length)}`); }
  if (d.odd) out.push(`odd ${d.odd.length} ${Object.keys(d.odd[0])} ${d.odd[0].u} ${d.odd[1]} ${Object.is(d.odd[2], -0)} ${d.odd[3]} ${d.odd[4]} ${typeof d.odd[5]}`);
  if (d.map) out.push(`map ${kind(d.map)} ${d.map.size} ${[...d.map.keys()].slice(0, 2)} ${d.map.get("self") === d.map} ${d.map.get("list").length} ${d.map.has(d.key)}`);
  if (d.set) out.push(`set ${kind(d.set)} ${d.set.size} ${d.set.has("a")} ${[...d.set][1].b}`);
  if (d.when) out.push(`date ${kind(d.when[0])} ${d.when[0].getTime()} ${d.when[0] === d.when[1]} ${d.when[2].getTime()}`);
  if (d.buffer) out.push(`buffer ${kind(d.buffer)} ${d.buffer.byteLength} ${[...new Uint8Array(d.buffer)]}`);
  if (d.read) out.push(`read ${JSON.stringify(d.read)}`);
  for (const line of out) console.log("message", tag, line);
};
const inner = { deep: [1, { two: 2 }] }, both = { inner }, cycle = { name: "c", list: [] };
cycle.self = cycle; cycle.list.push(cycle.list, cycle);
const part = new Part(3); part.next = new Part(4);
const messages = id([
  { shared: [both, both], inner }, { cycle }, { part }, { bytes: new Uint8Array([1, 2, 250]), floats: new Float64Array([0.5, -0]) },
  { lines: ["a", "bé世\u{1f600}", "c"] }, { odd: [{ u: undefined }, NaN, -0, null, 12n, true] },
  (() => { const key = { k: 1 }, map = new Map([["one", 1], [2, "two"], [key, "by object"], ["list", [1, 2]]]); map.set("self", map); return { map, key }; })(),
  { set: new Set(["a", { b: 2 }, "a"]) }, (() => { const at = new Date(1234567890123); return { when: [at, at, new Date(NaN)] }; })(), { buffer: new Uint8Array([5, 6, 7]).buffer },
  { read: Object.defineProperty({ get now() { return "got"; } }, "hidden", { value: 1, enumerable: false }) },
]);
const answers = [];
worker.onmessage = (e) => answers.push(e);
for (const m of messages) worker.postMessage(m);
const { port1, port2 } = new MessageChannel(), arrived = [];
port2.onmessage = (e) => arrived.push(e);
for (const m of messages) port1.postMessage(m);
for (const [what, value] of id([["a function", { f() {} }], ["a getter that throws", { get x() { throw new RangeError("no"); } }]])) {
  try { port1.postMessage(value); console.log("message", what, "was sent"); } catch (e) { console.log("message", what, e.name, e instanceof Error); }
}
const done = (tries) => {
  if (tries > 0 && answers.length + arrived.length < messages.length * 2) { setTimeout(done, 50, tries - 1); return; }
  for (const e of answers) show("worker", e);
  for (const e of arrived) show("port", e);
  worker.terminate(); port1.close();
};
setTimeout(done, 300, 100);
