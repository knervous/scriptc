// `list[i]?.name` where the types say the element is there: the chain answers undefined, as a value, a variable, a result
// or a field.
export {};
interface Row { next: Row | null; v: number; name: string; tag: { k: string } }
const list: Row[] = [{ next: null, v: 1, name: "a", tag: { k: "q" } }];
const at = (i: number) => list[i];
const answers: (() => unknown)[] = [
  () => list[3]?.v,
  () => { const r = list[3]; return r?.v; },
  () => { const r = list[3]; const v = r?.v; return v; },
  () => { const r = list[3]; const s = r?.name; return s === undefined; },
  () => { const r = list[3]; return r?.tag.k; },
  () => { const r = list[3]; return r?.tag?.k.length; },
  () => at(3)?.tag,
  () => { let r = list[3]; const n = r?.next; return n; },
  () => JSON.stringify({ s: list[3]?.name, t: list[3]?.tag }),
  () => (list[3]?.name ?? "none") + (list[3]?.v || 4),
  () => `${list[0]?.v} ${list[0]?.tag?.k.length} ${at(0)?.name} ${list[0]?.next}`,
];
for (const answer of answers) console.log(answer());
