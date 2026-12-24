// @ts-nocheck
class Held { constructor(n) { this.size = n; this.name = "held"; } }
class Lacks { constructor() { this.other = 1; } }
class Gets { get size() { return 7; } note = "own"; }
const size = (o) => o.size, name = (o) => o.name, note = (o) => o.note, length = (o) => o.length;
const text = (v) => (typeof v === "string" ? JSON.stringify(v) : typeof v === "function" ? "function" : typeof v === "object" && v !== null ? "object" : String(v));
export function run(log, typed) {
  const list = [1, "two"];
  function named() {} named.size = 10; named.note = "on a function";
  const later = new Lacks(); later.size = 11;
  const bare = Object.create(null); bare.size = 12;
  const inherits = Object.create({ size: 13, note: "above" });
  const receivers = [...typed, { size: 1, name: "plain" }, {}, bare, inherits, new Held(2), new Lacks(), later, new Gets(), list, [], named, class Local { static size = 14; }, "text", "", 5, true, 5n, Symbol("s"),
    new Set([1, 2, 3]), new Uint8Array(4), /x/, new Error("e"), null, undefined];
  const read = (f, o) => { try { return text(f(o)); } catch (e) { return e.constructor.name; } };
  for (let round = 0; round < 2; round++) receivers.forEach((o, i) => log(`${round} ${i}: ${[size, name, note, length].map((f) => read(f, o)).join(" ")}`));
}
