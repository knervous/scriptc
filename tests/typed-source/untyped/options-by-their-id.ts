// A generic method whose result a conditional type finds by the id it is given; a class whose instances go where those of a
// wider type argument are expected.
class Option<K extends number, V> { readonly id: K; readonly name: string; readonly value: V; constructor(id: K, name: string, value: V) { this.id = id; this.name = name; this.value = value; } }
const Options = { wrap: new Option<0, boolean>(0, "wrap", true), size: new Option<1, number>(1, "size", 12), fonts: new Option<2, { family: string }>(2, "fonts", { family: "mono" }) };
type OptionsType = typeof Options;
type KeyById<T extends number> = { [K in keyof OptionsType]: OptionsType[K]["id"] extends T ? K : never }[keyof OptionsType];
type ValueOf<T extends Option<any, any>> = T extends Option<any, infer R> ? R : never;
type ValueById<T extends number> = NonNullable<ValueOf<OptionsType[KeyById<T>]>>;
class Box<T> { private readonly fn: () => T; constructor(fn: () => T) { this.fn = fn; } get(): T { return this.fn(); } }
class Editor { private readonly all: unknown[] = [Options.wrap.value, Options.size.value, Options.fonts.value]; getOption<T extends number>(id: T): ValueById<T> { return this.all[id] as ValueById<T>; } }
class Observed { private readonly editor = new Editor(); getOption<T extends number>(id: T): Box<ValueById<T>> { return new Box(() => this.editor.getOption(id)); } }
const o = new Observed(); console.log(o.getOption(0).get() === true, o.getOption(1).get() + 1, o.getOption(2).get().family);
interface Part { text(): string } interface RenderedPart<T extends Part> { part: T; dispose(): void } interface RenderedParts<T extends Part> { parts: RenderedPart<T>[]; dispose(): void }
class Rendered<T extends Part> implements RenderedParts<T> { readonly parts: RenderedPart<T>[]; constructor(parts: RenderedPart<T>[]) { this.parts = parts; } dispose(): void { for (const p of this.parts) p.dispose(); } }
class A implements Part { n = 1; text(): string { return "a" + this.n; } } class B implements Part { text(): string { return "b"; } }
interface Participant<T extends Part = Part> { render(parts: T[]): RenderedParts<T> }
class PA implements Participant<A> { render(parts: A[]): Rendered<A> { return new Rendered(parts.map((part) => ({ part, dispose: () => { part.n++; } }))); } }
class PB implements Participant<B> { render(parts: B[]): Rendered<B> { return new Rendered<B>(parts.map((part) => ({ part, dispose: () => {} }))); } }
function render(parts: Part[], p: Participant): RenderedParts<Part> { return parts.length === 0 ? new Rendered([]) : p.render(parts); }
const a = new A(), all = [render([a], new PA()), render([new B()], new PB()), render([], new PA())]; for (const r of all) { console.log(r.parts.map((p) => p.part.text()).join(), r.parts.length); r.dispose(); } console.log(a.n);
export {};
