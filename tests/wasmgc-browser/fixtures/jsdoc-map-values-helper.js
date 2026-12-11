/** @param {string[]} words */
export function tally(words) {
  /** @type {Map<string, number[]>} */
  const at = new Map();
  for (let i = 0; i < words.length; i++) { const l = at.get(words[i]); if (l) l.push(i); else at.set(words[i], [i]); }
  return `${at.size} ${at.get("a").join("+")} ${at.get("b").length} ${at.get("c")}`;
}
/** @type {Map<string, number>} */
const counts = new Map();
/** @type {Map<string, { n: number, tag: string }>} */
const rows = new Map();
export function count(word) {
  counts.set(word, (counts.get(word) ?? 0) + 1);
  const row = rows.get(word);
  if (row === undefined) rows.set(word, { n: 1, tag: word.toUpperCase() });
  else { row.n++; rows.get(word).tag += "!"; }
  return [counts.get(word), rows.get(word).n, rows.get(word).tag, counts.get("none"), typeof rows.get("none"), rows.get("none")?.n].join();
}
/** Buckets of ids, read back through a list the checker types from the Map. */
export function buckets() {
  /** @type {Map<string, number[]>} */
  const byKey = new Map();
  /** @type {number[][]} */
  const rows = [];
  for (let id = 0; id < 5; id++) {
    rows.push([id, id * 2]);
    const key = `k${id % 2}`;
    const bucket = byKey.get(key);
    if (bucket) bucket.push(id); else byKey.set(key, [id]);
  }
  let sum = 0;
  for (const id of byKey.get("k0") ?? []) sum += rows[id][1];
  return `${byKey.get("k0").join()} ${byKey.get("k1").join()} ${sum} ${rows.length}`;
}
