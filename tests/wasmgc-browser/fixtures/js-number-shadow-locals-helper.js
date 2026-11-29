// Untyped locals that hold numbers from element reads and arithmetic, written into arrays: the values are numbers
// most of the time, and sometimes undefined, a string, an object with valueOf, a BigInt, NaN, -0 or Infinity; some
// locals escape to other uses (pushed, compared, passed, returned) between their number uses.
export class Grid {
  constructor(values) { this.cells = values.slice(); }
  // Pairs of cells combined into the first four slots, as a matrix product writes its elements.
  mix(a, b) {
    const ae = a.cells, be = b.cells, te = this.cells;
    const a0 = ae[0], a1 = ae[1], b0 = be[0], b1 = be[1];
    te[0] = a0 * b0 + a1 * b1;
    te[1] = a0 * b1 - a1 * b0;
    te[2] = a0 / b0 + 1;
    te[3] = a1 + b1;
    return this;
  }
}
const seen = [];
const note = (v) => { seen.push(typeof v === "number" ? (Object.is(v, -0) ? "-0" : String(v)) : typeof v + ":" + String(v)); return v; };
export function mixes() {
  const out = [];
  const rows = [
    [[1, 2], [3, 4]], [[0.5, -0], [-0, 2]], [[NaN, 1], [1, Infinity]], [[1], [2]],
    [["2", 3], [4, 5]], [[{ valueOf: () => 7 }, 1], [2, 3]], [[10n, 1n], [2n, 3n]],
  ];
  for (let r = 0; r < rows.length; r++) {
    const x = rows[r][0], y = rows[r][1], g = new Grid([9, 9, 9, 9, 9]);
    try { g.mix(new Grid(x), new Grid(y)); out.push(g.cells.map((v) => (Object.is(v, -0) ? "-0" : typeof v === "string" ? JSON.stringify(v) : String(v))).join(" ")); }
    catch (e) { out.push(`${e instanceof TypeError ? "TypeError" : "other"}: ${e.message}`); }
  }
  return out.join(" | ");
}
// A local defined from numbers and other values on different paths, read as a number, compared, and kept.
export function paths(list) {
  const kept = [];
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    let v = list[i];
    if (i % 3 === 2) v = v + "!";
    const w = v * 2;
    total = total + w;
    if (w === 4) kept.push(v);
    note(w);
  }
  return `${total} [${kept.join(",")}] ${seen.splice(0).join(",")}`;
}
// A tree over locals whose values are objects with valueOf: the conversions run in the generic operators' order.
export function order() {
  const log = [];
  const v = (name, n) => ({ valueOf() { log.push(name); return n; } });
  const items = /** @type {any[]} */ ([v("a", 2), v("b", 3), 4, v("d", 5), "6"]);
  const a = items[0], b = items[1], c = items[2], d = items[3], e = items[4];
  const out = [a * b + c * d, a - b - c, c * c + c, c + e, (a + c) * (d - c)];
  const kept = [0, 0, 0, 0];
  kept[0] = a * c + d;
  kept[1] = c * c - c;
  return `${out.join(",")} ${kept.join(",")} ${log.join("")}`;
}
// Writes into a frozen array and into an array that starts as numbers and then receives a string.
export function stores() {
  const nums = new Grid([1, 2, 3]).cells;
  const a = nums[0], b = nums[1];
  nums[2] = a + b;
  nums[3] = a * 10;
  const s = nums[1] + "x";
  nums[1] = s;
  const frozen = /** @type {any} */ (Object.freeze([1, 2]));
  let msg = "none";
  try { const f0 = frozen[0]; frozen[1] = f0 + 1; } catch (e) { msg = e instanceof TypeError ? "TypeError" : "other"; }
  return `${JSON.stringify(nums)} ${JSON.stringify(frozen)} ${msg}`;
}
