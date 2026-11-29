// Instances of a JavaScript class held in local bindings and passed between functions.
class Gauge {
  reading = 0;
  label;
  constructor(label) { this.label = label; }
  get doubled() { return this.reading * 2; }
  set doubled(v) { this.reading = v / 2; }
  bump(n) { this.reading += n; return this; }
  describe() { return `${this.label}:${this.reading}`; }
}
function feed(g, n) { for (let i = 0; i < n; i++) g.bump(i); return g.doubled; }
function swapLabels(a, b) { const t = a.label; a.label = b.label; b.label = t; return [a.describe(), b.describe()].join(" "); }
export function run(print) {
  const g = new Gauge("a"), h = new Gauge("b");
  print(`${feed(g, 4)} ${feed(h, 2)} ${g.describe()} ${h.describe()} ${swapLabels(g, h)}`);
  g.doubled = 10;
  print(`${g.reading} ${g.doubled} ${g.bump(1).bump(2).describe()}`);
  const same = g;
  print(`${same === g} ${g === h} ${g == same} ${g !== h} ${[h, g].indexOf(g)} ${new Set([g, g, h]).size}`);
  print(`${"reading" in g} ${"doubled" in g} ${"missing" in g} ${Object.keys(g).join(",")}`);
  h.extra = 5;
  print(`${Object.keys(h).join(",")} ${JSON.stringify({ ...h })} ${JSON.stringify(h)} ${"extra" in h}`);
  delete h.extra;
  print(`${Object.keys(h).join(",")} ${"extra" in h} ${String(h.extra)}`);
  h.label = () => "from a function";
  print(`${typeof h.label} ${h.label()}`);
  const kind = (x) => (typeof x === "object" && x !== null ? "object" : typeof x);
  print(`${kind(g)} ${g instanceof Gauge} ${h instanceof Gauge}`);
  const keep = () => g;
  const pair = { first: g, second: h };
  print(`${keep().describe()} ${keep() === g} ${pair.first === g} ${pair.second.reading} ${String(g)}`);
}
