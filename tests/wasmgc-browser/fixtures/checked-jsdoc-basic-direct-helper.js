/**
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
function scale(x, y) {
  const t = x * y;
  return t + x;
}

/**
 * @param {number} x
 * @param {string} s
 */
function show(x, s) {
  return typeof x + ":" + typeof s + ":" + (x + s) + ":" + String(x) + s.length;
}

/** @param {boolean} b */
function flip(b) { return b ? "yes" : "no"; }

/** @param {number} n */
function count(n) {
  let total = 0;
  for (let i = 0; i < n; i++) total += i;
  return total;
}

const VALUES = [3, -0, NaN, 2.5, 12345.5, "3", "", undefined, null, true, false, 10n, { valueOf() { return 7; } }, [4]];
const label = (v) => typeof v === "bigint" ? v + "n" : typeof v === "object" && v !== null ? "obj" : String(v);

export function run(log) {
  // Typed callers: literals and arithmetic the compiler holds as numbers.
  log("typed " + scale(2, 3) + " " + scale(0.5, 4) + " " + count(5) + " " + show(1, "a") + " " + flip(true));
  // Untyped callers: every value kind, through the entry check.
  for (const v of VALUES) {
    let a, b, c, d;
    try { a = String(scale(v, 2)); } catch (e) { a = e.constructor.name; }
    try { b = show(v, v); } catch (e) { b = e.constructor.name; }
    try { c = flip(v); } catch (e) { c = e.constructor.name; }
    try { d = String(count(v)); } catch (e) { d = e.constructor.name; }
    log(label(v) + " | " + a + " | " + b + " | " + c + " | " + d);
  }
  // A typed result crossing back into untyped code: -0, NaN, a large and a small integer.
  const r = [scale(-0, 1), scale(NaN, 1), scale(2 ** 40, 1), scale(1, 1)];
  log(r.map((x) => Object.is(x, -0) ? "-0" : String(x)).join(",") + " " + r.map((x) => typeof x).join(","));
}
