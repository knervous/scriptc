// A class with an optional parameter whose type has that class among its own.
interface Disposable { dispose(): void }
interface Part { n: number }
interface RenderedPart<T extends Part> { part: T; dispose(): void }
interface RenderedParts<T extends Part> extends Disposable { parts: RenderedPart<T>[] }
class Rendered<T extends Part> implements RenderedParts<T> { readonly parts: RenderedPart<T>[]; private readonly rest?: Disposable; constructor(parts: RenderedPart<T>[], rest?: Disposable) { this.parts = parts; this.rest = rest; } dispose(): void { for (const p of this.parts) p.dispose(); this.rest?.dispose(); } }
class A implements Part { n = 1; } class B implements Part { n = 2; s = "s"; } class C implements Part { n = 3; c = 1; } class D implements Part { n = 4; d = 1; } class E implements Part { n = 5; e = 1; }
class Store implements Disposable { private readonly all: Disposable[] = []; add<T extends Disposable>(x: T): T { this.all.push(x); return x; } dispose(): void { while (this.all.length) this.all.pop()!.dispose(); } }
const store = new Store(), log: string[] = [];
const rest: Disposable | undefined = { dispose() { log.push("rest"); } };
store.add(new Rendered<A>([{ part: new A(), dispose: () => { log.push("a"); } }], rest));
store.add(new Rendered<B>([{ part: new B(), dispose: () => { log.push("b"); } }]));
store.add(new Rendered<C>([], rest)); store.add(new Rendered<D>([])); store.add(new Rendered<E>([], store.add(new Store()))); const p: Rendered<Part> = new Rendered<Part>([{ part: new C(), dispose() { log.push("p"); } }], undefined); store.add(p);
console.log(p.parts[0].part.n); store.dispose(); console.log(log.join());
export {};
