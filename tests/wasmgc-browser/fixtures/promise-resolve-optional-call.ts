// Promise.resolve over a call that may not happen: `undefined`, or the promise the call answers.
class Rows { async update(n: number): Promise<{ n: number } | undefined> { return n > 0 ? { n } : undefined; } }
class Holder { rows: Rows | undefined; update(n: number): Promise<{ n: number } | undefined> { return Promise.resolve(this.rows?.update(n)); } }
const h = new Holder();
const first = await h.update(1);
console.log(first === undefined);
h.rows = new Rows();
const second = await h.update(2), third = await h.update(0);
console.log(second?.n, third === undefined);
// A list typed by the interface, joined with the list of the only class that implements it.
interface Part { text(): string }
interface Maker<T extends Part = Part> { make(n: number): T[] }
class A implements Part { readonly n: number; constructor(n: number) { this.n = n; } text(): string { return "a" + this.n; } }
class MakeA implements Maker<A> { make(n: number): A[] { return [new A(n), new A(n + 1)]; } }
const makers: Maker[] = [new MakeA(), new MakeA()];
let parts: Part[] = [];
for (const m of makers) parts = parts.concat(m.make(parts.length));
console.log(parts.map((p) => p.text()).join());
export {};
