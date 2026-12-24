// @ts-nocheck
class Held { constructor(n) { this.size = n; this.name = "held"; } }
class Lacks { constructor() { this.other = 1; } }
class Gets { get size() { return 7; } }
// Constructors compiled to structs of their own, declaring the same names.
function Part(size, name) { this.size = size; this.name = name; this.next = null; }
Part.prototype.note = "from the prototype";
function Bare(count) { this.count = count; this.size = 0; }
const size = (o) => o.size, name = (o) => o.name, next = (o) => o.next, note = (o) => o.note, count = (o) => o.count;
const text = (v) => (typeof v === "object" && v !== null ? `object ${v.size}` : String(v));
export function run(log, typed) {
  const a = new Part(1, "a"), b = new Part(2.5, "b"), grown = new Part(3, "grown"), dropped = new Part(4, "dropped"), above = Object.create(a), bare = new Bare(9);
  a.next = b; grown.extra = 1; delete dropped.name; b.size = "text"; bare.size = bare;
  const receivers = [...typed, a, b, grown, dropped, above, bare, { size: 1, name: "plain" }, new Held(2), new Lacks(), new Gets(), [1], "text", 5];
  for (let round = 0; round < 3; round++) receivers.forEach((o, i) => log(`${round} ${i}: ${[size, name, next, note, count].map((f) => text(f(o))).join(" ")}`));
}
