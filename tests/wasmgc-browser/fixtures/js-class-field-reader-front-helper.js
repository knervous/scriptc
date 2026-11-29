// Untyped reads of fields that every instance of a class family has from construction, next to a class whose
// accessor answers the same name, plain objects with the same keys, and a delete.
export class Part {
  constructor(label) {
    this.label = label;
    this.weight = 1;
    this.parts = [];
  }
}
export class Bolt extends Part {
  constructor() { super("bolt"); this.thread = 0.5; }
}
export class Nut extends Bolt {}
export class Gear {
  constructor() { this.label = "gear"; this.teeth = 12; this.parts = [1]; }
  get weight() { return this.teeth * 2; }
  set weight(v) { this.teeth = v; }
}
export class Spring {
  constructor() { this.label = "spring"; this.weight = 0.25; }
}
export function describe(p) { return `${p.label}:${p.weight}:${p.parts === undefined ? "-" : p.parts.length}`; }
export function total(list) { let w = 0; for (const p of list) w += p.weight; return w; }
export function relabel(p, label) { p.label = label; return p; }
export function reweigh(p, w) { p.weight = w; return p; }
export function remove(o, k) { return delete o[k]; }
