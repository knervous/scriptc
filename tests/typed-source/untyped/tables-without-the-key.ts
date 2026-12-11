// `table[key]` with a key that isn't there answers undefined, whatever the value type says: tests, defaults, variables,
// results, fields and arguments.
export {};
class C { v: number; constructor(v: number) { this.v = v; } }
interface R { a: number }
type Dict<T> = { [k: string]: T };
const b: Dict<boolean> = {}, n: Dict<number> = Object.create(null), s: Dict<string> = {}, c: Dict<C> = {}, r: Dict<R> = {}, l: Dict<string[]> = {}, u: Dict<string | number> = {}, at: { [k: number]: C } = {};
const k = "k" + String(1);
console.log(`${!b[k]} ${!n[k]} ${!s[k]} ${!c[k]} ${!r[k]} ${!l[k]} ${!u[k]} ${!at[3]}`);
const add = (rule: string) => { if (!b[rule]) { b[rule] = true; return "added"; } return "known"; };
console.log(add("x"), add("x"), b["y"] && 1, n[k] || 5, s[k] || "q", n[k] ?? 6);
console.log(b["y"] === undefined, n[k] === undefined, s[k] === "a", c[k] === undefined, typeof u[k], typeof r[k], n[k] === 3);
const get = (key: string) => c[key], has = (key: string): boolean => !!c[key], orNull = (key: string): C | null => c[key] || null;
console.log(get("q") === undefined, has("q"), orNull("q"), get("q")?.v);
class Table {
  private readonly map: Dict<R> = Object.create(null);
  get(key: string): R { return this.map[key]; }
  has(key: string): boolean { return !!this.map[key]; }
  first(key: string): number { const x = this.map[key]; if (typeof x === "undefined") return 0; return x.a; }
  set(key: string): void { this.map[key] = { a: 2 }; }
}
const table = new Table();
console.log(table.has("a"), table.first("a"), table.get("a") === undefined);
table.set("a");
console.log(table.has("a"), table.first("a"), table.get("a").a);
n["p"] = (n["p"] || 0) + 1;
n["q"]++;
console.log(n["p"], n["q"], `${s["none"]} ${n["none"]}`, s["none"] + "x", n["none"] > 1);
const deep: Dict<Dict<number>> = {};
deep["x"] = deep["x"] || {};
deep["x"]["y"] = (deep["x"]["y"] || 0) + 1;
console.log(JSON.stringify(deep), ((x: R | undefined) => x === undefined)(r["none"]));
// A receiver or a callee is needed there: both throw.
const calls: Dict<(...args: any[]) => unknown> = { sum: (x: number, y: number) => x + y };
console.log(calls["sum"](...[1, 2]));
for (const use of [() => calls["none"](1), () => r["none"].a, () => [...l["none"]]]) try { use(); console.log("went on"); } catch (e) { console.log((e as Error).name); }
