// members of a class that are wider than the interface a guard narrowed it to
interface Sel { start: number; isEmpty(): boolean }
class Selection implements Sel { start: number; constructor(n: number) { this.start = n; } isEmpty(): boolean { return this.start === 0; } }
interface Editor { getSelections(): Selection[] | null; getSelection(): Selection | null; hasModel(): this is Active }
interface Active extends Editor { getSelections(): Selection[]; getSelection(): Selection }
class Widget implements Editor { private list: Selection[] | null; constructor(list: Selection[] | null) { this.list = list; } getSelections(): Selection[] | null { return this.list; } getSelection(): Selection | null { return this.list && this.list[0]; } hasModel(): this is Active { return this.list !== null; } }
class Format { private readonly editor: Editor; constructor(editor: Editor) { this.editor = editor; }
  trigger(): string { if (!this.editor.hasModel()) return "none"; if (this.editor.getSelections().length > 1 || !this.editor.getSelection().isEmpty()) return "many"; return this.editor.getSelections().map((s) => s.start).join() + [...this.editor.getSelections()].length; } }
console.log([null, [], [new Selection(0)], [new Selection(1), new Selection(2)]].map((l) => l && l.length === 0 ? "-" : new Format(new Widget(l)).trigger()).join(" "));
// the lists of a participant's parts joined
interface Part { owner: Participant<Part>; text(): string }
interface Participant<T extends Part = Part> { compute(n: number): T[]; render(parts: T[]): Rendered<T> }
interface RenderedPart<T extends Part> { part: T; dispose(): void }
class Rendered<T extends Part> { readonly parts: RenderedPart<T>[]; constructor(parts: RenderedPart<T>[]) { this.parts = parts; } dispose(): void { for (const p of this.parts) p.dispose(); } }
class A implements Part { owner: Participant<A>; n: number; constructor(owner: Participant<A>, n: number) { this.owner = owner; this.n = n; } text(): string { return "a" + this.n; } }
class B implements Part { owner: Participant<B>; constructor(owner: Participant<B>) { this.owner = owner; } text(): string { return "b"; } }
class AP implements Participant<A> { compute(n: number): A[] { return [new A(this, n), new A(this, n + 1)]; } render(parts: A[]): Rendered<A> { return new Rendered(parts.map((part) => ({ part, dispose: () => console.log("gone", part.n) }))); } }
class BP implements Participant<B> { compute(): B[] { return [new B(this)]; } render(parts: B[]): Rendered<B> { return new Rendered(parts.map((part) => ({ part, dispose: () => {} }))); } }
class Computer { private readonly all: Participant[]; constructor(all: Participant[]) { this.all = all; }
  sync(n: number): Part[] { let result: Part[] = []; for (const p of this.all) result = result.concat(p.compute(n)); return result.filter((x) => !!x); }
  one(parts: Part[], p: Participant<Part>): Rendered<Part> { const own = parts.filter((x) => x.owner === p); return own.length > 0 ? p.render(own) : new Rendered([]); } }
const ap = new AP(), c = new Computer([ap, new BP()]), parts = c.sync(3);
console.log(parts.map((p) => p.text()).join(), c.one(parts, ap).parts.length, c.one([], ap).parts.length); c.one(parts, ap).dispose();
// a promise of a call that may not happen
class Rows { async update(n: number): Promise<{ part: A } | undefined> { return n > 0 ? { part: new A(ap, n) } : undefined; } }
class Holder { rows: Rows | undefined; update(n: number): Promise<{ part: A } | undefined> { return Promise.resolve(this.rows?.update(n)); } }
const h = new Holder(); h.update(1).then((r) => { console.log(r); h.rows = new Rows(); return h.update(2); }).then((r) => { console.log(r!.part.n); return h.update(0); }).then((r) => console.log(r));

// what another class's method asks of it: an assertion to a class the interface has several of
interface Service { pick(n: number): Promise<number>; readonly name: string }
class Control implements Service { readonly name = "control"; async pick(n: number): Promise<number> { return n + 1; } own(n: number): number { return n * 2; } }
class Embedded implements Service { private readonly c = new Control(); get active(): Service { return this.c; } get name(): string { return this.active.name; } async pick(n: number): Promise<number> { return (this.active as unknown as Control).pick(n); } own(n: number): number { return (this.active as unknown as Control).own(n); } }
class Standalone implements Service { private map = new Map<string, Embedded>(); get active(): Service { let e = this.map.get("a"); if (!e) { e = new Embedded(); this.map.set("a", e); } return e; } get name(): string { return "s" + this.active.name; } async pick(n: number): Promise<number> { return (this.active as unknown as Embedded).pick(n); } own(n: number): number { return (this.active as unknown as Embedded /* as the editor does */).own(n); } }
const services: Service[] = [new Standalone(), new Control(), new Embedded()]; for (const s of services) s.pick(4).then((n) => console.log(s.name, n)); console.log(new Standalone().own(4));
// a filter that takes fewer arguments than its bound
interface NewState<T extends { update: (value: T) => void }> { filters?: T; loop?: boolean }
class State<T extends { update: (value: T) => void } = { update: () => {} }> { private _filters: T | null = null; n = 0; change(s: NewState<T>): number { if (typeof s.loop !== "undefined") this.n++; if (typeof s.filters !== "undefined") { if (this._filters) this._filters.update(s.filters); else this._filters = s.filters; this.n += 2; } return this.n; } }
const st = new State(); let updates = 0; console.log(st.change({ loop: true }), st.change({ filters: { update: () => { updates++; return {}; } } }), st.change({ filters: { update: () => { updates += 10; return {}; } } }), updates);
export {};
