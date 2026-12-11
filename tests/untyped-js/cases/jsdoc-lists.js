// JSDoc that types lists of lists and Maps describes the values; untyped code may still store anything in them, and a
// list read back from a Map is the same list.

/** @param {number[]} t @param {number} x */
function weigh(t, x) {
  const a = t[0], b = t[1], c = t[2];
  return a * x + b - c;
}

/** @param {number[][]} triangles @param {number} x */
function total(triangles, x) {
  let sum = 0;
  for (const t of triangles) sum += weigh(t, x);
  return sum;
}

/** @returns {(word: string) => string} */
function grouper() {
  /** @type {Map<string, number[]>} */
  const byKey = new Map();
  /** @type {number[][]} */
  const rows = [];
  let next = 0;
  return (word) => {
    const id = next++;
    rows.push([id, id * 2, 1]);
    const bucket = byKey.get(word);
    if (bucket) bucket.push(id); else byKey.set(word, [id]);
    const ids = byKey.get(word) ?? [];
    let sum = 0;
    for (const at of ids) sum += rows[at][1];
    return `${word}:${ids.join("+")} sum ${sum} rows ${rows.length} total ${total(rows, 2)}`;
  };
}

const group = grouper();
for (const word of ["a", "b", "a", "c", "a"]) console.log(group(word));

/** @type {Map<string, { n: number, tag: string }>} */
const counted = new Map();
for (const word of ["x", "y", "x"]) {
  const row = counted.get(word);
  if (row === undefined) counted.set(word, { n: 1, tag: word });
  else { row.n++; row.tag += "!"; }
}
console.log([...counted].map(([k, v]) => `${k}=${v.n}${v.tag}`).join(" "), counted.get("none"));

/** @type {number[][]} */
const grid = [[1, 2, 3], [4, 5, 6]];
grid[0][1] = "two";
grid[1].push(undefined);
const inner = grid[1];
inner[0] = 40;
console.log(JSON.stringify(grid), total(grid, 1), grid[1] === inner, typeof grid[0][1]);
