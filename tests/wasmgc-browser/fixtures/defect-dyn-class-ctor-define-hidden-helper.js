// A constructor that defines a declared field non-enumerable (defect-dyn-class-ctor-define-hidden.ts).
class Hidden { a; b; constructor() { Object.defineProperty(this, "a", { value: 5, enumerable: false, writable: true, configurable: true }); this.b = 2; } }
export function describe() {
  try {
    const h = new Hidden();
    const d = Object.getOwnPropertyDescriptor(h, "a");
    return `keys=${Object.keys(h).join(",")} names=${Object.getOwnPropertyNames(h).join(",")} a=${h.a} enumerable=${d.enumerable} json=${JSON.stringify(h)}`;
  } catch (e) { return `threw ${e.name}: ${e.message}`; }
}
