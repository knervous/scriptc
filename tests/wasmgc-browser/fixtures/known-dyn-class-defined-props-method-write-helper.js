// A class's method writes `this.unit` and `this.fixed`, names its constructor defines as non-writable properties: the
// write must throw (strict code), and every instance keeps the defined values.
export class Gauge {
  constructor() {
    Object.defineProperties(this, {
      unit: { enumerable: true, configurable: true, value: "m" },
      fixed: { value: "fixed" },
    });
  }
  rename() { try { this.unit = "km"; return "renamed"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } }
  refix() { try { this.fixed = "changed"; return "changed"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } }
}
export function run() {
  const a = new Gauge(), b = new Gauge();
  return `method ${a.rename()} ${a.unit} ${a.refix()} ${a.fixed} | other ${b.unit} ${b.fixed} | keys ${Object.keys(b).join(",")}`;
}
