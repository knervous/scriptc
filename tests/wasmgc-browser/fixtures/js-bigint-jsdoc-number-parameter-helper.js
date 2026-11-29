// A parameter the checker types as a number (its default is one), given the result of untyped arithmetic.
function total(start = 0, step = 1) { return [start, step]; }
export function run(a, b) { return total(a * b, a - b); }
/** @param {number} start */
function documented(start) { return [start]; }
export function runDocumented(a, b) { return documented(a * b); }

// The parameter's own uses: a return computed from it, a JSDoc parameter it is forwarded to, a default-valued one.
/** @param {number} n */
function squared(n) { return n * n; }
/**
 * @param {number} n
 * @param {number} k
 */
function forwarded(n, k) { return squared(n) + squared(k); }
function defaulted(n = 1) { return n * n; }
export function runForwarded(a, b) { return [squared(a * b), forwarded(a - b, a * b), defaulted(a * a)]; }

// A method parameter stored in a field and read back.
class Tally {
  constructor() { this.last = 0; this.count = 0; }
  /** @param {number} v */
  add(v) { this.last = v; this.count++; return this; }
}
export function runMethod(a, b) { const t = new Tally().add(a * b).add(b - a); return [t.last, t.count]; }
