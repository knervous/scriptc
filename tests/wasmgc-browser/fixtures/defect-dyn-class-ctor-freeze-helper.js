// A constructor that freezes its instance (defect-dyn-class-ctor-freeze.ts).
class Settled { a = 1; b; constructor() { this.b = 2; Object.freeze(this); } }
export function describe() {
  try {
    const s = new Settled();
    let threw = "no";
    try { s.a = 9; } catch (e) { threw = e.name; }
    return `keys=${Object.keys(s).join(",")} a=${s.a} frozen=${Object.isFrozen(s)} threw=${threw}`;
  } catch (e) { return `threw ${e.name}: ${e.message}`; }
}
