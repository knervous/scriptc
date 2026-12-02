// The table every UI example draws: rows of an id and a label, created, appended, updated, swapped, selected, removed
// and cleared. The labels come from a seeded generator, so every framework and every build draws the same rows.

export interface Row {
  id: number;
  label: string;
}

const ADJECTIVES = ["pretty", "large", "big", "small", "tall", "short", "long", "handsome", "plain", "quaint", "clean",
  "elegant", "easy", "angry", "crazy", "helpful", "mushy", "odd", "unsightly", "adorable", "important", "inexpensive",
  "cheap", "expensive", "fancy"];
const COLOURS = ["red", "yellow", "blue", "green", "pink", "brown", "purple", "brown", "white", "black", "orange"];
const NOUNS = ["table", "chair", "house", "bbq", "desk", "car", "pony", "cookie", "sandwich", "burger", "pizza", "mouse",
  "keyboard"];

let nextId = 1;
let seed = 1;
/** A small deterministic generator (a 32-bit LCG), so both builds draw identical rows. */
function random(max: number): number {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % max;
}

export function buildRows(count: number): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < count; i++) {
    rows.push({ id: nextId++, label: `${ADJECTIVES[random(ADJECTIVES.length)]!} ${COLOURS[random(COLOURS.length)]!} ${NOUNS[random(NOUNS.length)]!}` });
  }
  return rows;
}

/** Every tenth row with " !!!" appended, as new row objects (immutable updates, which every framework here accepts). */
export function updateEveryTenth(rows: readonly Row[]): Row[] {
  const next = rows.slice();
  for (let i = 0; i < next.length; i += 10) {
    const row = next[i]!;
    next[i] = { id: row.id, label: `${row.label} !!!` };
  }
  return next;
}

/** The second and the second-to-last rows trade places (when there are enough rows). */
export function swapRows(rows: readonly Row[]): Row[] {
  const next = rows.slice();
  if (next.length > 998) {
    const a = next[1]!;
    next[1] = next[998]!;
    next[998] = a;
  }
  return next;
}

/** The operations every example's toolbar offers, by the `data-op` name the page's timings key on. */
export const OPS: readonly { op: string; label: string }[] = [
  { op: "create", label: "Create 1,000 rows" },
  { op: "create-many", label: "Create 10,000 rows" },
  { op: "append", label: "Append 1,000 rows" },
  { op: "update", label: "Update every 10th row" },
  { op: "swap", label: "Swap rows" },
  { op: "clear", label: "Clear" },
];
