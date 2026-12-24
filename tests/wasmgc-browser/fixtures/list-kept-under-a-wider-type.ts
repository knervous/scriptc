// @known-defect(engine): a list given where a list of a wider type is expected is copied, so what one side adds never reaches the other
// @known-defect-expect: run: exit:1 undefined is not representable in the target union
// A list given where a list of a wider record, a base class or an interface is expected is the same list: what the other
// side adds, removes and reorders is seen by both, and an added record read back through the narrower type is that record.
{
interface Base { id: string; size?: number }
interface Group { items: Base[]; title?: string }
const lists: Base[][] = [];
function keep(g: Group): void { lists.push(g.items); }
const group = { items: [{ id: "one", size: 5 }] };
keep(group);
for (const list of lists) list.push({ id: "added" });
console.log("L", group.items.length, lists[0] === group.items);
}
{
interface Base { id: string; size?: number }
const lists: Base[][] = [];
const items = [{ id: "one", size: 5 }];
lists.push(items);
for (const list of lists) list.push({ id: "added" });
console.log("L2", items.length, lists[0] === items);
}
{
class Animal { name = "a"; } class Dog extends Animal { bark = 1; }
const lists: Animal[][] = []; const dogs = [new Dog()]; lists.push(dogs); lists[0].push(new Animal());
console.log("N1", dogs.length, lists[0] === dogs);
}
{
interface Named { name: string } class Dog implements Named { name = "d"; bark = 1; }
const lists: Named[][] = []; const dogs = [new Dog()]; lists.push(dogs); lists[0].push({ name: "x" });
console.log("N2", dogs.length, lists[0] === dogs);
}
{
interface Base { id: string; size?: number }
function add(list: Base[]): void { list.push({ id: "added" }); }
const items = [{ id: "one", size: 5 }]; add(items);
console.log("N5", items.length);
}
{
interface Base { id: string; size?: number }
class Store { items: Base[] = []; use(list: Base[]): void { this.items = list; } add(b: Base): void { this.items.push(b); } }
const items = [{ id: "one", size: 5 }]; const store = new Store(); store.use(items); store.add({ id: "added" }); items.push({ id: "own", size: 1 });
console.log("N6", items.length, store.items.length, store.items === items);
}
{
interface Base { id: string; size?: number }
const m = new Map<string, Base[]>(); const items = [{ id: "one", size: 5 }]; m.set("a", items); m.get("a")!.push({ id: "added" }); m.get("a")!.sort((a, b) => a.id < b.id ? -1 : 1);
console.log("N7", items.map((x) => x.id).join(), m.get("a") === items);
}
{
interface Base { id: string; size?: number; tag?: string }
interface Item { id: string; size: number; tag?: string }
const items: Item[] = [{ id: "one", size: 5 }];
const add = (list: Base[]): void => { list.push({ id: "added", size: 2 }); list.unshift({ id: "first" }); };
add(items);
let total = 0;
for (const item of items) { total += item.size ?? 0; item.tag = "seen"; }
const last = items[items.length - 1]!;
console.log(items.length, total, last.id, last.tag, items.map((x) => x.id).join(), items.find((x) => x.id === "added")?.size, items.pop()?.id, items.indexOf(last));
}
// (a class's own list field: the class is known to the compiler before the lists that share a storage are)
{
interface Button { pressed: boolean; value: number }
interface ButtonLike { pressed?: boolean; value?: number }
interface PadLike { id?: string; buttons: ButtonLike[] }
class Pad {
  buttons: Button[] = [];
  id: string;
  constructor(id: string) { this.id = id; }
  press(i: number): void { this.buttons[i]!.pressed = true; this.buttons[i]!.value = 1; }
}
const held: ButtonLike[][] = [];
const watch = (list: ButtonLike[]): void => { held.push(list); list.push({ pressed: false, value: 0.25 }); };
const count = (pad: PadLike): number => { let n = 0; for (const b of pad.buttons) if (b.pressed) n++; return n; };
const show = (list: ButtonLike[]): string => list.map((b) => `${b.pressed} ${b.value}`).join(", ");
const pad = new Pad("one");
pad.buttons.push({ pressed: false, value: 0 }, { pressed: false, value: 0 });
watch(pad.buttons);
pad.press(1);
console.log("P", pad.buttons.length, held[0]!.length, held[0]![1]!.pressed, held[0]![1]!.value, count(pad));
held[0]![0]!.pressed = true;
pad.buttons.reverse();
console.log(show(pad.buttons), "|", show(held[0]!), count(pad));
}
// (maps and sets of what such a list holds keep storage of their own)
{
interface Base { id: string; size?: number }
interface Item { id: string; size: number }
const items: Item[] = [{ id: "one", size: 5 }, { id: "two", size: 6 }];
const lists: Base[][] = []; lists.push(items); lists[0]!.push({ id: "added", size: 7 });
const byId = new Map<string, Item>(), seen = new Set<Item>(), sizes = new Map<Item, number>(), groups = new Map<string, Item[]>();
for (const item of items) { byId.set(item.id, item); seen.add(item); sizes.set(item, item.size * 2); }
groups.set("all", items);
const added = byId.get("added")!;
added.size = 8;
console.log("M", items[2] === added, seen.has(items[2]!), sizes.get(items[2]!), groups.get("all")!.length, items[2]!.size);
const again: Base[] = [...byId.values()]; again.push({ id: "more" });
console.log([...byId.keys()].join(), again.length, [...seen].map((x) => x.size).join(), [...sizes.keys()].length, byId.delete("one"), byId.size);
}
export {};
