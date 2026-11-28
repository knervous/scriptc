// Vector-like classes iterable through a generator method, iterated and spread through untyped values.
export class Vec2 {
  constructor(x, y) { this.x = x; this.y = y; }
  *[Symbol.iterator]() { yield this.x; yield this.y; }
}
export class Rgb {
  constructor(r, g, b) { this.r = r; this.g = g; this.b = b; }
  *[Symbol.iterator]() { yield this.r; yield this.g; yield this.b; }
}
export function sum(values) { let total = 0; for (const v of values) total += v; return total; }
export function flat(items) { const out = []; for (const item of items) out.push(...item); return out.join(","); }
