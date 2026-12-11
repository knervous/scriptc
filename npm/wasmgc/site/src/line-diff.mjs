// A line diff of a module and its TypeScript copy, for the walkthrough's Before/After viewer and the changed-line
// counts regen.mjs records. Lines match by their text with the indentation set aside (a class's members are indented
// one step in the copy, which is not a change of what they say), as a longest common subsequence; between two matched
// lines, a stretch only one side has is removed or added. In a stretch both have, each removed line pairs with the
// added line most like it (`function Plant(sku) {` with `constructor(sku) {`): those are changed, the rest added or
// removed (a class's declared fields are added).

/** Per line of `before` ("same", "removed", "changed") and of `after` ("same", "added", "changed"). */
export function lineDiff(before, after) {
  const a = before.split("\n"), b = after.split("\n");
  const ka = a.map((l) => l.trim()), kb = b.map((l) => l.trim());
  // lengths[i][j]: the longest common subsequence of a[i..] and b[j..].
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    lengths[i][j] = ka[i] === kb[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  const marksA = new Array(a.length).fill("same"), marksB = new Array(b.length).fill("same");
  let i = 0, j = 0, gapA = [], gapB = [];
  const close = () => {
    for (const k of gapA) marksA[k] = "removed";
    for (const k of gapB) marksB[k] = "added";
    const free = new Set(gapB);
    for (const k of gapA) {
      let best = -1, score = 0.3;
      for (const l of free) { const s = likeness(ka[k], kb[l]); if (s > score) { score = s; best = l; } }
      if (best >= 0) { free.delete(best); marksA[k] = "changed"; marksB[best] = "changed"; }
    }
    gapA = []; gapB = [];
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && ka[i] === kb[j]) { close(); i++; j++; }
    else if (j < b.length && (i === a.length || lengths[i][j + 1] >= lengths[i + 1][j])) gapB.push(j++);
    else gapA.push(i++);
  }
  close();
  return { before: marksA, after: marksB };
}

/** How alike two lines read, 0 to 1: the share of their character pairs in common (Dice's coefficient). */
function likeness(x, y) {
  if (x === y) return 1;
  if (x.replace(/;$/, "") === y.replace(/;$/, "")) return 0.9;
  if (x.length < 2 || y.length < 2) return 0;
  const pairs = new Map();
  for (let i = 0; i < x.length - 1; i++) { const p = x.slice(i, i + 2); pairs.set(p, (pairs.get(p) ?? 0) + 1); }
  let common = 0;
  for (let i = 0; i < y.length - 1; i++) { const p = y.slice(i, i + 2), n = pairs.get(p) ?? 0; if (n > 0) { common++; pairs.set(p, n - 1); } }
  return (2 * common) / (x.length - 1 + y.length - 1);
}

/** How many lines of `after` the diff marks (added or changed). */
export const changedLineCount = (before, after) => lineDiff(before, after).after.filter((m) => m !== "same").length;
