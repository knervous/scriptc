// JavaScript classes whose fields come into being in different ways (dyn-class-field-definition-order.ts).
const show = (o) => `keys=${Object.keys(o).join(",")} json=${JSON.stringify(o)} entries=${Object.entries(o).map(([k, v]) => `${k}:${String(v)}`).join(",")} forin=${(() => { const ks = []; for (const k in o) ks.push(k); return ks.join(","); })()}`;

class Swapped { a; b; constructor() { this.b = 2; this.a = 1; } }
class Unassigned { a; b = 1; c; constructor() { this.c = 3; } }
class Extra { a = 1; constructor() { this.z = 3; this.y = 2; } }
class Base { constructor() { this.init(); } init() {} }
class Derived extends Base { x = 7; y; init() { this.y = 1; this.w = 2; } }
class Redefined { a; b; constructor() { Object.defineProperty(this, "a", { value: 5, enumerable: true, writable: true, configurable: true }); this.b = 2; } }
class Private { #p = 1; q = 2; get p() { return this.#p; } }
class Deleted { a = 1; b = 2; }

const cases = {
  swapped: () => show(new Swapped()),
  unassigned: () => { const u = new Unassigned(); return `${show(u)} in=${"a" in u} own=${Object.prototype.hasOwnProperty.call(u, "a")}`; },
  extra: () => show(new Extra()),
  derived: () => { const dv = new Derived(); return `${show(dv)} y=${String(dv.y)} names=${Object.getOwnPropertyNames(dv).join(",")}`; },
  private: () => { const p = new Private(); return `${show(p)} p=${p.p}`; },
  enumerableDefine: () => { const e = new Redefined(); return `${show(e)} a=${e.a}`; },
  twice: () => { const t1 = new Swapped(), t2 = new Swapped(); t2.c = 4; return `${show(t1)} | ${show(t2)}`; },
  deleted: () => { const del = new Deleted(); const k = ["a"][0]; delete del[k]; del.a = 3; return show(del); },
};
export const names = Object.keys(cases);
export function run(name) {
  try { return `${name} ${cases[name]()}`; } catch (e) { return `${name} threw ${e.name}: ${e.message}`; }
}
