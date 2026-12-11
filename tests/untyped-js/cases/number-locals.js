// @ts-nocheck
// Untyped variables that only take part in arithmetic hold a number without a box, and whatever else arrives keeps its value,
// its conversions and their order.
const log = [];
const loud = (name, value) => ({ valueOf() { log.push(`${name}.valueOf`); return value; } });
const show = (name, run) => {
  log.length = 0;
  let out;
  try { out = run(); } catch (error) { out = `${error.constructor.name}: ${error.message}`; }
  console.log(name, typeof out, Object.is(out, -0) ? "-0" : String(out), log.join(" "));
};

// Three values with their weights, at positions 0, 3 and 6 with the weights at 2, 5 and 8: the weighted mean, and a
// point placed between the first and the last weight, mixing positions 1, 4 and 7. Every local takes part only in
// arithmetic and comparisons.
function blend(t, x, z) {
  const a0 = t[0], w0 = t[2], a1 = t[3], w1 = t[5], a2 = t[6], w2 = t[8];
  const weight = w0 + w1 + w2;
  if (weight > -1e-9 && weight < 1e-9) return null;
  const mean = (a0 * w0 + a1 * w1 + a2 * w2) / weight;
  const along = (x * w0 + z * w2) / weight;
  const rest = 1 - along;
  if (Math.abs(weight) > 1e9 || along < -1e-6 || rest < -1e-6 || mean < -1e6) return null;
  return along * t[1] + rest * t[4] + mean * t[7];
}
const samples = [2, 5, 1, 6, 3, 2, 4, 1, 3];
show("blend", () => [blend(samples, 1, 0), blend(samples, 9, 9), blend(samples, 0, 0)].join());
show("typed array", () => blend(new Float64Array(samples), 1, 0));
show("text", () => blend(samples.map(String), 1, 0));
show("texts and numbers", () => blend(samples.map((n, i) => (i % 2 ? n : `${n}`)), "1", 0));
show("no weight", () => blend([1, 1, 0, 1, 1, 0, 1, 1, 0], 1, 1));
show("bigint", () => blend(samples.map((n) => BigInt(n)), 1n, 0n));
show("too short", () => blend([1, 2, 3], 1, 1));
show("objects", () => blend(samples.map((n, i) => (i === 0 || i === 5 ? loud(`c${i}`, n) : n)), 1, 0));
show("null", () => blend(null, 1, 1));

// The same variable written again: numbers, text, BigInt and back.
function walk(list, steps) {
  let at = list[0], last = list[0] - 0;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i], next = at + step;
    last = next - at;
    at = next;
  }
  return at + last;
}
show("walk numbers", () => walk([1], [2, 3, 4.5]));
show("walk to text", () => walk([1], [2, "3", 4]));
show("walk with objects", () => walk([1], [2, loud("step", 5), 4]));
show("walk with bigint", () => walk([1n], [2n, 3n]));
show("walk throws", () => walk([1], [2, 3n]));
show("walk minus zero", () => walk([-0], []));
show("walk symbol", () => walk([1], [Symbol("s")]));

// Left in the middle of a loop, with values that need releasing held.
function search(list, limit) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i], b = a + list[0], c = b * 1;
    if (b < 0) continue;
    if (c > limit) return b + a;
    if (i === 5) break;
  }
  return "none";
}
show("search", () => [search([1, 2, 30], 20), search([-1, 2, 3], 20), search(["1", "2", "30"], 20), search([1, 1, 1, 1, 1, 1, 1], 20)].join());
show("search throws", () => search([1, 2n], 20));

// Read as something else too, captured, shadowed, or left without a value: these keep their box.
function others(list) {
  const kept = list[0] * 2, seen = list[1] - 1, bare = list[2] + 1;
  let late;
  if (list.length > 2) late = list[2] * 3;
  const read = () => seen + 1;
  return [kept, typeof kept, read(), bare === 4, `${bare}`, late, late - 1].join();
}
show("others", () => [others([1, 2, 3]), others([1, 2]), others(["4", "5", "6"])].join(" | "));

// A swap through two such variables, and a variable that its own new value reads twice.
function swap(list) {
  let a = list[0] - 0, b = list[1] - 0;
  for (let i = 0; i < 3; i++) { const sum = a + b; a = b - 0; b = sum * 1; a = a * a - a; }
  return a * 1000 + b;
}
show("swap", () => [swap([1, 2]), swap(["3", 4]), swap([undefined, 1]), swap([null, true])].join());
let total = 0;
for (let i = 0; i < 20000; i++) { const t = blend(samples, i % 3, i % 2); if (t !== null) total += t; }
console.log(total);
