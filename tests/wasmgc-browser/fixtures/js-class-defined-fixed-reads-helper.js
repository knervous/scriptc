// Fixed data properties (neither writable nor configurable) that JavaScript constructors define on `this`, read hot
// at shared sites across many classes, after every kind of write, delete and redefinition has been tried on them.
let ticket = 100;
const shared = { tag: "shared" };
export class Ledger {
  constructor(owner) {
    Object.defineProperty(this, "serial", { value: ticket++ });
    this.owner = owner;
    Object.defineProperties(this, {
      anchor: { value: shared },
      zero: { value: -0, enumerable: true },
      blank: { enumerable: true },
      odd: { value: NaN, writable: false, configurable: false },
      open: { value: "open", writable: true, enumerable: true, configurable: true },
    });
    this.after = "after";
  }
  describe() { return `${this.owner}#${this.serial}`; }
}
export class Journal extends Ledger {
  constructor(owner) { super(owner); Object.defineProperty(this, "serial", { value: this.serial }); this.pages = 3; }
}
export class Draft extends Ledger {
  constructor(owner) {
    super(owner);
    let refused = "kept";
    try { Object.defineProperty(this, "serial", { value: -1 }); refused = "redefined"; } catch (e) { refused = e instanceof TypeError ? "TypeError" : "other"; }
    this.refused = refused;
  }
}
// A constructor that hands `this` to a method before its definition: the method reads the name while it is absent.
export class Early {
  constructor() { this.seen = this.peek(); Object.defineProperty(this, "serial", { value: 7 }); }
  peek() { return this.serial === undefined ? "absent" : "present"; }
}
// A configurable definition in a base, made fixed by the subclass.
export class Loose { constructor() { Object.defineProperty(this, "serial", { value: 1, configurable: true, writable: true }); } }
export class Tight extends Loose { constructor() { super(); Object.defineProperty(this, "serial", { value: 2, writable: false, configurable: false }); } }
// More classes defining the name, and two holding it as a field or a prototype member.
export class Card { constructor() { Object.defineProperty(this, "serial", { value: ticket++ }); } }
export class Badge { constructor() { Object.defineProperty(this, "serial", { value: ticket++ }); } }
export class Stamp { constructor() { Object.defineProperty(this, "serial", { value: ticket++ }); } }
export class Token { constructor() { Object.defineProperty(this, "serial", { value: ticket++ }); } }
export class Plain { constructor(n) { this.serial = n; } }
export class Proto { }
Proto.prototype.serial = "proto";
Ledger.prototype.anchor = "shadowed";

const readSerial = (o) => o.serial, readAnchor = (o) => o.anchor, readZero = (o) => o.zero, readBlank = (o) => o.blank, readOdd = (o) => o.odd;
const name = (e) => e instanceof TypeError ? "TypeError" : "other";
const attempt = (f) => { try { return String(f()); } catch (e) { return name(e); } };
export function hot(list, rounds) {
  let total = 0;
  for (let r = 0; r < rounds; r++) for (const o of list) { const v = readSerial(o); if (typeof v === "number") total += v; }
  return total;
}
export function run() {
  const a = new Ledger("a"), j = new Journal("j"), d = new Draft("d"), e = new Early(), t = new Tight();
  const others = [new Card(), new Badge(), new Stamp(), new Token(), new Plain(5), new Proto(), { serial: 9 }];
  const list = [a, j, d, e, t, ...others];
  const out = [];
  out.push(list.map((o) => String(readSerial(o))).join(","));
  out.push(`sum ${hot(list, 300)}`);
  out.push(`identity ${readAnchor(a) === shared} ${readAnchor(j) === readAnchor(d)} zero ${Object.is(readZero(a), -0)} blank ${readBlank(a)} odd ${Number.isNaN(readOdd(a))}`);
  out.push(`construction ${e.seen} ${d.refused} ${a.describe()} ${j.describe()}`);
  const key = ["ser", "ial"].join("");
  out.push(`write ${attempt(() => { a.serial = 1; return a.serial; })} ${attempt(() => { a[key] = 2; return a[key]; })} ${Reflect.set(a, "serial", 3)} ${attempt(() => Object.assign(a, { serial: 4 }).serial)}`);
  out.push(`delete ${attempt(() => delete a.serial)} ${attempt(() => delete a[key])} ${Reflect.deleteProperty(a, "serial")}`);
  out.push(`define ${attempt(() => Object.defineProperty(a, "serial", { value: a.serial }).serial)} ${attempt(() => Object.defineProperty(a, key, { value: 0 }))} ${Reflect.defineProperty(a, "serial", { value: a.serial, enumerable: true })} ${Reflect.defineProperty(t, "serial", { value: 2 })}`);
  out.push(`after ${list.map((o) => String(readSerial(o))).join(",")} sum ${hot(list, 300)}`);
  const d0 = Object.getOwnPropertyDescriptor(a, "serial"), z = Object.getOwnPropertyDescriptor(a, "zero");
  out.push(`descriptors ${JSON.stringify(d0)} ${JSON.stringify(z)} ${JSON.stringify(Object.getOwnPropertyDescriptor(t, "serial"))}`);
  out.push(`keys ${Object.keys(a).join(",")} | ${Object.getOwnPropertyNames(j).join(",")} | ${JSON.stringify(a)}`);
  out.push(`probes ${a.hasOwnProperty("serial")} ${"serial" in e} ${a.propertyIsEnumerable("serial")} ${a.propertyIsEnumerable("zero")} ${Object.hasOwn(new Proto(), "serial")}`);
  const copy = { ...a };
  out.push(`spread ${Object.keys(copy).join(",")} ${"serial" in copy} ${Object.entries(t).length}`);
  return out.join("\n");
}
