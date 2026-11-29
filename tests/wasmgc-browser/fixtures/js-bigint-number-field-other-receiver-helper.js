// Class fields the checker types as numbers (the constructor stores numbers), written from untyped arithmetic through
// receivers the checker does not tie to the class: a property write, a string-keyed write and a compound write.
export class Counter {
  constructor() { this.count = 0; this.total = 0; this.steps = 1; }
  sum() { return [this.count, this.total, this.steps]; }
}
export function bump(o, a, b) { o.count = a * b; return o.count; }
export function bumpKeyed(o, a, b) { o["total"] = a - b; return o.total; }
export function bumpCompound(o, a, b) { o.steps = a + b; o.steps *= b; return o.steps; }
// The fields read back through the class's own method.
export function readBack(o) { return o.sum(); }
