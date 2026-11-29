// Records made by one object literal, read and written where nothing else reaches (a sort comparator, a scoring pass),
// then changed under those sites: a key added, a key deleted and added back, a property turned into an accessor, an
// object frozen and written to.
function record(id, rank, label) { return { id, rank, label, score: 0 }; }
function byRank(a, b) { return a.rank - b.rank || a.id - b.id; }
function scoreAll(list, k) { for (let i = 0; i < list.length; i++) { const r = list[i]; r.score = r.rank * k + r.id; } }
function describe(list) { const out = []; for (let i = 0; i < list.length; i++) { const r = list[i]; out.push(`${r.id}:${r.rank}:${r.label}:${r.score}`); } return out.join(" "); }
export function run() {
  const list = [];
  for (let i = 0; i < 12; i++) list.push(record(i, (i * 7) % 5, i % 2 ? "odd" : "even"));
  const out = [];
  for (let round = 0; round < 3; round++) { list.sort(byRank); scoreAll(list, round + 2); }
  out.push(describe(list));
  // Wrong at run time: the same literal's objects no longer have its layout.
  list[0].extra = true;
  delete list[1].label; list[1].label = "back";
  Object.defineProperty(list[2], "rank", { get() { return 100; }, configurable: true });
  Object.freeze(list[3]);
  list.sort(byRank);
  try { scoreAll(list, 10); out.push("no throw"); } catch (e) { out.push(e instanceof TypeError ? "TypeError" : "other"); }
  out.push(describe(list));
  return out.join("\n");
}
