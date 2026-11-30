// Class instances whose constructor defines properties, handed to the page: the page's Object.keys, its writes to a
// writable and to a non-writable defined property, its deletion of a configurable one and its definition of a new
// one, each read back by compiled code.
export class Panel {
  constructor() {
    this.title = "panel";
    Object.defineProperties(this, {
      n: { writable: true, enumerable: true, configurable: true, value: 1 },
      hidden: { configurable: true, value: "hidden" },
    });
    this.after = 2;
  }
}
export class Badge {
  constructor() { Object.defineProperty(this, "n", { enumerable: true, value: 5 }); }
}
const attempt = (f) => { try { f(); return "ok"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } };
export function run(page) {
  const p = new Panel(), b = new Badge(), out = [];
  out.push(`page keys ${page.keys(p)} | ${page.keys(b)}`);
  out.push(`page write ${attempt(() => page.mutate(p))} ${p.n} | ${attempt(() => page.mutate(b))} ${b.n}`);
  out.push(`page delete ${attempt(() => page.deleteKey(p, "hidden"))} ${p.hidden} ${Object.getOwnPropertyNames(p).join(",")}`);
  out.push(`page define ${page.define(p)} | ${p.h} ${Object.keys(p).join(",")}`);
  return out.join("\n");
}
