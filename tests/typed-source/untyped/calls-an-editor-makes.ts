// calls of function fields, rejected results and narrowed elements, as an editor writes them
interface Cmd { run(): string }
class Base implements Cmd { range: string | null = null; close: string | null = null; run(): string { return "base"; } }
class Sub extends Base { constructor(r: string) { super(); this.range = r; this.close = r + "c"; } override run(): string { return "sub"; } }
class Other implements Cmd { run(): string { return "other"; } }
class Result { readonly commands: Array<Cmd | null>; constructor(commands: Array<Cmd | null>) { this.commands = commands; } }
function close(op: Result): void {
  const ranges: string[] = [];
  for (let i = 0; i < op.commands.length; i++) { const command = op.commands[i]; if (command instanceof Base && command.range && command.close) { ranges.push(command.close); ranges.push(command.range); } }
  console.log(ranges.join());
}
close(new Result([new Other(), null, new Sub("x"), new Base()]));
// a rejected promise returned where a class is expected
class Model { readonly items: string[]; constructor(items: string[]) { this.items = items; } }
async function provide(items: string[], stop: boolean): Promise<Model> { await null; if (stop) return Promise.reject(new Error("stopped")); return new Model(items); }
provide(["a"], false).then((m) => console.log(m.items.join())); provide([], true).catch((e) => console.log((e as Error).message));
// an async function where a function that answers unknown is expected
interface Action { id: string; run(...args: unknown[]): unknown }
function toAction(props: { id: string; run: Function }): Action { return { id: props.id, run: async (...args: unknown[]) => props.run(...args) }; }
(toAction({ id: "x", run: (a: number, b: number) => a + b }).run(2, 3) as Promise<number>).then((n) => console.log("ran", n));
// a filter called without its last argument
type Filter = (r: string) => boolean; type FilterWithLevel = (r: string, level: number) => boolean;
function inside(list: string[], filter?: Filter | FilterWithLevel): string[] { const out: string[] = []; if (filter && filter.length === 2) { list.forEach((r, i) => { if (filter(r, i)) out.push(r); }); } else for (const r of list) if (!filter || (filter as Filter)(r)) out.push(r); return out; }
console.log(inside(["a", "b"]).join(), inside(["a", "b"], (r: string) => r === "b").join(), inside(["a", "b", "c"], (r: string, n: number) => n > 0 && r !== "c").join());
// a type parameter's method called with another argument count than one of its classes has
class State<T extends { update: (value: T) => void } = { update: () => {} }> { private filters: T | null = null; change(next: { filters?: T }): void { if (typeof next.filters !== "undefined") { if (this.filters) this.filters.update(next.filters); else this.filters = next.filters; } } get(): T | null { return this.filters; } }
const state = new State(); let updates = 0; state.change({}); state.change({ filters: { update: () => { updates++; return {}; } } }); state.change({ filters: { update: () => ({}) } }); console.log(updates, state.get() !== null);
class Filters { n = 1; update(v: Filters): void { this.n += v.n; } }
const fs = new State<Filters>(); fs.change({ filters: new Filters() }); fs.change({ filters: new Filters() }); console.log(fs.get()!.n);
// typeof of a member read with several object arms
interface Md { value: string } class Md2 implements Md { value = "two"; extra = 1; }
interface Sig { label: string; documentation?: string | Md }
function hasDocs(s: Sig): boolean { if (s.documentation && typeof s.documentation === "string" && s.documentation.length > 0) return true; if (s.documentation && typeof s.documentation === "object" && s.documentation.value.length > 0) return true; return false; }
console.log(hasDocs({ label: "a" }), hasDocs({ label: "a", documentation: "x" }), hasDocs({ label: "a", documentation: { value: "v" } }), hasDocs({ label: "a", documentation: new Md2() }), hasDocs({ label: "a", documentation: { value: "" } }));
export {};
