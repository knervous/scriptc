// Inherited reads at warm sites where the object or a prototype on its chain is of a kind a cache of shapes must not
// answer from: a receiver in dictionary mode, a page object as a prototype, a prototype the page writes through its
// facade (an existing key and a new one), a getter that reads its receiver, and a Proxy as a prototype.
const show = (v) => (v === undefined ? "-" : String(v));
function reads(list, key, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i][key]; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
export function run(page) {
  const out = [];
  // A receiver in dictionary mode (many own keys), and one that became one through a deletion.
  const base = { tone: "base" };
  const big = Object.create(base);
  for (let i = 0; i < 70; i++) big[`k${i}`] = i;
  const cut = Object.create(base); cut.a = 1; cut.b = 2; Reflect.deleteProperty(cut, "a");
  const dicts = [big, cut];
  out.push(`dict warm: ${reads(dicts, "tone", 30)}`);
  base.tone = "base 2";
  big.tone = "own big";
  out.push(`dict changed: ${reads(dicts, "tone", 30)}`);
  Reflect.deleteProperty(big, "tone");
  cut.tone = "own cut";
  out.push(`dict own: ${reads(dicts, "tone", 30)}`);
  // A page object as a prototype.
  const made = page.make();
  const kids = [Object.create(made), Object.create(made)];
  out.push(`page proto: ${reads(kids, "n", 30)} ${reads(kids, "label", 3)}`);
  page.touch(made);
  out.push(`page proto touched: ${reads(kids, "n", 30)}`);
  // A compiled prototype the page writes through its facade.
  const proto = { n: 1 };
  const heirs = [Object.create(proto), Object.create(Object.create(proto))];
  out.push(`facade warm: ${reads(heirs, "n", 30)} ${reads(heirs, "h", 30)}`);
  page.mutate(proto);
  out.push(`facade write: ${reads(heirs, "n", 30)}`);
  out.push(`facade define: ${page.define(proto).split("|").slice(0, 2).join("|")} ${reads(heirs, "h", 30)}`);
  // A getter on a prototype that reads its receiver.
  const shaper = { get size() { return `size of ${this.name}`; } };
  const named = [Object.create(shaper), Object.create(shaper)];
  named[0].name = "first"; named[1].name = "second";
  out.push(`getter: ${reads(named, "size", 30)}`);
  named[1].name = "renamed";
  out.push(`getter receiver: ${reads(named, "size", 30)}`);
  // A Proxy as a prototype.
  let calls = 0;
  const trap = new Proxy({}, { get(t, k, r) { calls++; return k === "tone" ? `trap ${calls > 0}` : undefined; } });
  const proxied = [Object.create(trap)];
  out.push(`proxy: ${reads(proxied, "tone", 30)} ${calls > 0}`);
  return out.join("\n");
}
