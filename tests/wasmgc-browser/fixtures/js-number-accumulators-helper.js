// @ts-nocheck
const sum = (a) => { let s = 0; for (const x of a) s += x; return s; };
const difference = (a) => { let s = 100; for (const x of a) s -= x; return s; };
const product = (a) => { let s = 1; for (const x of a) s = s * x; return s; };
const front = (a) => { let s = 0; for (const x of a) s = x + s; return s; };
const mean = (a) => { let s = 0, n = 0; for (const x of a) { s += x; n++; } return s / n; };
/** The accumulator read otherwise while it grows: compared, stored, tested, joined to text, returned early. */
const watched = (a) => { let s = 0; const seen = []; for (const x of a) { s += x; seen.push(s); if (s === 6) seen.push("six"); if (s > 50) return [seen, `over ${s}`]; if (!s) seen.push("falsy"); } return [seen, typeof s, s]; };
/** Bitwise operators read it as an int: it keeps its int form. */
const hash = (a) => { let h = 7; for (const x of a) { h = h + x; h = (h << 5) - h | 0; } return h; };
const mixed = (a) => { let s = 0; for (const x of a) s += x; return [s | 0, s >>> 1, ~s]; };
/** Reset in the loop, and two accumulators that feed each other. */
const runs = (a) => { let s = 0, best = 0; for (const x of a) { s += x; if (s < 0) s = 0; if (s > best) best = s; } return best; };
const pair = (a) => { let p = 0, q = 1; for (const x of a) { p = p + q; q = q + x; } return [p, q]; };
const nested = (rows) => { let s = 0; for (const row of rows) { let t = 0; for (const x of row) t += x; s += t; } return s; };
const captured = (a) => { let s = 0; const add = (x) => { s += x; }; for (const x of a) add(x); return s; };
const thrown = (a) => { let s = 0; try { for (const x of a) { s += x; if (x === "stop") throw new Error("stopped"); } } catch (e) { return [s, e.message]; } return s; };
export function run(log) {
  const text = (v) => Array.isArray(v) ? `[${v.map(text).join(" ")}]` : typeof v === "bigint" ? `${v}n` : typeof v === "string" ? JSON.stringify(v) : Object.is(v, -0) ? "-0" : String(v);
  const tried = (f, a) => { try { return text(f(a)); } catch (e) { return e.constructor.name; } };
  const order = [];
  const lists = [
    ["ints", [1, 2, 3, 4]], ["none", []], ["fractions", [0.5, 0.25, -1.5]], ["negative zero", [-0, -0]], ["large", [2147483647, 1, 2 ** 53, 1]], ["overflow", [1e308, 1e308]],
    ["NaN", [1, NaN, 2]], ["text late", [1, 2, "3", 4]], ["text", ["a", "b"]], ["stop", [1, "stop", 2]], ["undefined", [1, undefined, 2]], ["null", [1, null, 2]], ["booleans", [true, false, true]],
    ["BigInts", [1n, 2n]], ["objects", [{ valueOf() { order.push("a"); return 2; } }, { toString() { order.push("b"); return "t"; } }]], ["lists", [[1], [2, 3]]], ["hole", (() => { const a = [1]; a[2] = 5; return a; })()],
    ["typed", new Float32Array([0.5, 1.5])], ["set", new Set([4, 5, 6])], ["string", "12"],
  ];
  for (const entry of lists) log(`${entry[0]}: ${[sum, difference, product, front, mean, watched, hash, mixed, runs, pair, captured, thrown].map((f) => tried(f, entry[1])).join(" ")}`);
  log(`nested ${tried(nested, [[1, 2], [3], [], [0.5]])} ${tried(nested, [[1], ["x"], [2]])} order ${order.join("")}`);
}
