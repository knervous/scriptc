/**
 * @param {number} x
 * @returns {number}
 */
export function neg(x) { return -x; }

/**
 * @param {number} x
 * @param {number} y
 */
export function div(x, y) { return x / y; }

/**
 * @param {string} s
 * @param {number} n
 */
export function rep(s, n) { let out = ""; for (let i = 0; i < n; i++) out += s; return out; }

/**
 * @param {boolean} b
 * @param {number} n
 */
export function pick(b, n) { return b ? n : "no"; }

const show = (v) => Object.is(v, -0) ? "-0" : typeof v + ":" + String(v);

export function run(log) {
  const vals = [neg(0), neg(-0), neg(NaN), neg(2 ** 31), neg(-(2 ** 30)), neg(1e-320), div(1, 0), div(-1, 0), div(0, -5), div(0, 0)];
  log(vals.map(show).join(" "));
  const viaDyn = [neg(JSON.parse("0")), neg(JSON.parse("-1")), div(JSON.parse("1"), JSON.parse("3")), neg("0"), div("6", "2")];
  log(viaDyn.map(show).join(" "));
  log(show(rep("ab", 3)) + " " + show(rep("x", 0)) + " " + show(rep("x", "2")) + " " + show(rep(1, 2)) + " " + rep("y".repeat(40), 2).length);
  log([pick(true, 1), pick(false, 1), pick(1, 2), pick(true, "s")].map(show).join(" "));
  const m = new Map([[neg(-0), "a"], [neg(0), "b"]]);
  log(String(m.size) + " " + Object.is([...m.keys()][0], 0) + " " + [neg(-0)].includes(0) + " " + (neg(0) === 0));
}
