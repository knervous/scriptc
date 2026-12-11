// a Set where the program's own history interface is expected
interface History<T> { delete(t: T): boolean; add(t: T): this; has(t: T): boolean; clear(): void; forEach(fn: (value: T, value2: T, set: Set<T>) => void, thisArg?: unknown): void; replace?(t: T[]): void }
class StoredHistory implements History<string> {
  private values = new Set<string>(); saved = 0;
  delete(t: string): boolean { return this.values.delete(t); } add(t: string): this { this.values.add(t); this.saved++; return this; } has(t: string): boolean { return this.values.has(t); }
  clear(): void { this.values.clear(); } forEach(fn: (value: string, value2: string, set: Set<string>) => void): void { this.values.forEach(fn); } replace(t: string[]): void { this.values = new Set(t); }
}
class Navigator<T> {
  private readonly history: History<T>; private list: T[] = [];
  constructor(history: History<T> = new Set(), first: readonly T[] = []) { this.history = history; for (const t of first) this.add(t); }
  add(t: T): void { this.history.delete(t); this.history.add(t); this.list = []; this.history.forEach((v) => this.list.push(v)); }
  replace(list: T[]): void { if (this.history.replace) this.history.replace(list); else { this.history.clear(); for (const t of list) this.history.add(t); } this.list = []; this.history.forEach((v) => this.list.push(v)); }
  get all(): readonly T[] { return this.list; }
}
interface Options { readonly label: string; readonly history?: History<string> }
function box(options: Options): Navigator<string> { return new Navigator(options.history, ["x"]); }
const stored = new StoredHistory(), given = new Set(["q", "x"]);
const a = box({ label: "a", history: stored }), b = box({ label: "b", history: given }), c = box({ label: "c" }), d = new Navigator<number>();
for (const n of [a, b, c]) { n.add("y"); n.add("x"); console.log(n.all.join()); n.replace(["r"]); console.log(n.all.join()); }
d.add(4); console.log(d.all[0] + 1, stored.saved, [...given].join());
// either the value or a record that holds it
interface Expr { keys(): string[] }
class Has implements Expr { readonly key: string; constructor(key: string) { this.key = key; } keys(): string[] { return [this.key]; } }
class Not implements Expr { readonly key: string; constructor(key: string) { this.key = key; } keys(): string[] { return ["!" + this.key]; } }
interface Toggle { condition: Expr; icon?: string; tooltip?: string | { value: string } }
interface Item { id: string; toggled?: Has | Not | Toggle }
function describe(item: Item): string {
  if (!item.toggled) return item.id;
  const toggled = ((item.toggled as { condition: Expr }).condition ? item.toggled : { condition: item.toggled }) as { condition: Expr; icon?: string; tooltip?: string | { value: string } };
  return [item.id, toggled.condition.keys().join(), toggled.icon, typeof toggled.tooltip === "string" ? toggled.tooltip : toggled.tooltip?.value].join(" ");
}
console.log(describe({ id: "1" })); console.log(describe({ id: "2", toggled: new Has("k") })); console.log(describe({ id: "3", toggled: new Not("k") }));
console.log(describe({ id: "4", toggled: { condition: new Has("m"), icon: "i", tooltip: { value: "tip" } } }));
export {};
