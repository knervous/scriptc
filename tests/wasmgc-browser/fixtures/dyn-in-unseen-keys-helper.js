// Presence tests and method reads of names that no object has had as a key yet, before and after one gains it: on
// plain objects, through a prototype, on constructor objects, and a class method replaced on its prototype.
class Greeter { greet() { return "hi " + this.name; } constructor(name) { this.name = name; } }
class Loud extends Greeter { }
function Point(x) { this.x = x; }
const has = (o) => ["qq1" in o, "qq2" in o, "qq3" in o, "toString" in o, "hasOwnProperty" in o, "__proto__" in o, "greet" in o, "x" in o].map((b) => (b ? 1 : 0)).join("");
const callGreet = (o) => { const f = o.greet; return typeof f === "function" ? f.call(o) : String(f); };
export function run() {
  const out = [];
  const plain = { a: 1 }, base = {}, child = Object.create(base), g = new Greeter("g"), l = new Loud("l"), p = new Point(1), bare = Object.create(null);
  const all = [plain, child, g, l, p, bare];
  out.push(all.map(has).join(" "), callGreet(g), callGreet(l), callGreet(plain));
  plain.qq1 = 1;
  out.push(all.map(has).join(" "));
  base.qq2 = 2;
  out.push(all.map(has).join(" "), child.qq2);
  p.qq3 = 3;
  out.push(all.map(has).join(" "));
  delete plain.qq1;
  out.push(all.map(has).join(" "));
  const other = { greet() { return "own " + this.a; }, a: 5 };
  out.push(callGreet(other), callGreet(g), callGreet(l), has(other));
  bare.greet = () => "bare";
  out.push(has(bare), callGreet(bare));
  return out.join("\n");
}
