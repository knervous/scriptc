// An own property defined over a class accessor's name (defect-dyn-own-property-accessor-name.ts).
class Dial {
  _n = 1;
  get n() { return this._n; }
}
export function describe() {
  const a = new Dial(), b = new Dial();
  try {
    Object.defineProperty(b, "n", { value: 7, writable: true, enumerable: true, configurable: true });
    return `${a.n} ${b.n} ${Object.keys(b).join(",")} ${Object.prototype.hasOwnProperty.call(b, "n")}`;
  } catch (e) { return `threw ${e.name}: ${e.message}`; }
}
