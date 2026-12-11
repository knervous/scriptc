// @ts-nocheck
// `const [x, z] = list[i]` reads a row's numbers, and every other row goes through its iterator.
const show = (name, run) => {
  let out;
  try { out = run(); } catch (error) { out = `${error.constructor.name}: ${error.message}`; }
  console.log(name, typeof out, String(out));
};

// A closed path of points: twice its signed area (the shoelace sum), its bounding box, and how far a point lies outside
// the box (0 inside). Each corner's coordinates take part only in arithmetic and comparisons.
function outline(points, px, py) {
  let twice = 0;
  let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    const [x1, y1] = points[i];
    const [x2, y2] = points[j];
    twice += x1 * y2 - x2 * y1;
    if (x1 < left) left = x1 * 1;
    if (x1 > right) right = x1 * 1;
    if (y1 < low) low = y1 * 1;
    if (y1 > high) high = y1 * 1;
  }
  const gapX = px < left ? left - px : px > right ? px - right : 0;
  const gapY = py < low ? low - py : py > high ? py - high : 0;
  return `${Math.abs(twice) / 2}/${right - left}x${high - low}/${gapX + gapY}`;
}
const square = [[0, 0], [6, 0], [6, 3], [0, 3]];
const made = [];
for (const [x, z] of square) made.push([x, z]);
const parsed = JSON.parse("[[0,0],[6,0],[6,3],[0,3]]");
for (const [name, list] of [["literal", square], ["made", made], ["parsed", parsed]])
  show(name, () => [outline(list, 1, 2), outline(list, 9, 2), outline(list, 6, 3), outline(list.slice(0, 2), 1, 1)].join());
show("texts", () => outline([["0", "0"], ["6", "0"], ["6", "3"]], 3, 1));
show("typed arrays", () => outline([new Float32Array([0, 0]), new Float32Array([6, 0]), new Float32Array([6, 3])], 3, 1));
show("longer rows", () => outline([[0, 0, 9], [6, 0, 9], [6, 3, 9]], 3, 1));
show("short row", () => outline([[0, 0], [6], [6, 3]], 3, 1));
show("not a row", () => outline([[0, 0], 5, [6, 3]], 3, 1));
show("no list", () => outline(undefined, 3, 1));

const sum = (list, i) => { const [a, , c] = list[i]; return a + c; };
const rows = [[1, 2, 3], [4, 5, 6], [7, 8, 9]];
show("skipped", () => [sum(rows, 0), sum(rows, 2)].join());
show("past the end", () => sum(rows, 3) === undefined ? "" : "read");
show("fraction", () => sum(rows, 0.5) === undefined ? "" : "read");
rows[1].push(10);
rows[0][0] = 0.5;
show("written", () => [sum(rows, 0), sum(rows, 1)].join());
rows[1].length = 1;
show("shortened", () => sum(rows, 1));
const generated = { *[Symbol.iterator]() { try { yield 1; yield 2; yield 3; yield 4; } finally { console.log("closed"); } } };
show("iterable", () => sum([generated], 0));
show("map", () => { const [k, v] = [new Map([[1, 2]]), 0][0]; return `${k} ${v}`; });
let total = 0;
for (let i = 0; i < 3000; i++) {
  const [a, b] = [[i, 1], ["x", i], [i, 0.5]][i % 3];
  if (a > b) total += a - b;
}
console.log(total);
