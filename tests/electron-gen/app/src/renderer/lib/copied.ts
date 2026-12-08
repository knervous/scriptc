// Data that arrives in a message, read as typed data (tuples and records nested in it) and copied with structuredClone
// before the page edits its copy, as an editor's draft is. A list drawn from message data keeps the records and functions
// its callbacks return.
interface Stamp { id: string; at: [number, number, number]; light?: { color: [number, number, number] } | null }
interface Kit { id: string; stamps: Stamp[] }
interface Reply { id: number; data?: unknown }
type Row = Record<string, unknown>;

const asked = new Map<number, (value: unknown) => void>();
const ask = <T>(id: number): Promise<T> => new Promise<T>((done) => { asked.set(id, done as (value: unknown) => void); });

interface Leaf { tag: string; text: string; press: () => void }
type Child = Leaf | string | null | readonly (Leaf | string)[];
interface List<T> { items: readonly T[]; keep: (item: T) => boolean; name: (item: T) => string }

let pressed = 0;
const press = (child: Child): string => {
  if (!Array.isArray(child)) return "none";
  let tags = "";
  for (const leaf of child as readonly (Leaf | string)[]) if (typeof leaf === "object") { leaf.press(); tags += leaf.tag + leaf.text; }
  return tags;
};
function listed<T>(list: List<T>, narrowed: boolean): string {
  const shown = narrowed ? list.items.filter((item) => list.keep(item)) : list.items;
  const child: Child = shown.map((item) => ({ tag: "li", text: list.name(item), press: () => { pressed += 1; } }));
  const names = shown.reduce<Map<string, T>>((all, item) => all.set(list.name(item), item), new Map());
  return `${press(child)}${names.size}${pressed}`;
}

export async function copied(): Promise<string> {
  const channel = new MessageChannel();
  channel.port1.onmessage = (event: MessageEvent<Reply>) => asked.get(event.data.id)?.(event.data.data);
  const kits = ask<Kit[]>(1), table = ask<{ rows: Row[] }>(2);
  channel.port2.postMessage({ id: 1, data: [{ id: "k", stamps: [{ id: "s", at: [1, 2, 3], light: { color: [1, 0, 0] } }, { id: "t", at: [4, 5, 6], light: null }] }] });
  channel.port2.postMessage({ id: 2, data: { rows: [{ id: 8 }, { id: 7, name: null, tags: ["x"], deep: { a: [1, { b: 2 }] } }] } });
  const stamps = (await kits)[0]!.stamps.map((s) => `${s.id}${s.at.join("")}${s.light?.color[0] ?? "dark"}`).join(",");
  const row = (await table).rows.find((r) => r.id === 7);
  const draft: Row = row ? structuredClone(row) : {};
  (draft.deep as { a: unknown[] }).a[0] = 9;
  const list: List<Row> = { items: (await table).rows, keep: (r) => r.id === 8, name: (r) => String(r.id) };
  const lists = `${listed(list, false)} ${listed(list, true)}`;
  channel.port1.close();
  const kit: Kit = { id: "own", stamps: [{ id: "u", at: [7, 8, 9] }] };
  const copy = structuredClone(kit);
  copy.stamps[0]!.at[0] = 0;
  return `${stamps} ${JSON.stringify(draft)} ${JSON.stringify(row)} ${copy.stamps[0]!.at.join("")}${kit.stamps[0]!.at.join("")} ${lists}`;
}
