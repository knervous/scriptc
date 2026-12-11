// An optional method of an interface that one class lacks and a class below it has.
interface Part { owner: Participant<Part> }
interface Participant<T extends Part = Part> { readonly order: number; suggest?(n: number): string | null; sync(n: number): T[]; handle?(): void }
class Mark implements Part { owner: Participant<Mark>; constructor(owner: Participant<Mark>) { this.owner = owner; } }
class Other implements Part { owner: Participant<Other>; constructor(owner: Participant<Other>) { this.owner = owner; } }
class Base implements Participant<Mark> { readonly order: number = 3; sync(n: number): Mark[] { return n > 0 ? [new Mark(this)] : []; } }
class Inlay extends Base implements Participant<Mark> { override readonly order: number = 6; suggest(n: number): string | null { return n > 0 ? "s" + n : null; } override sync(): Mark[] { return []; } }
class Alone implements Participant<Other> { readonly order = 1; n = 0; sync(): Other[] { return [new Other(this)]; } handle(): void { this.n++; } }
const all: Participant[] = [new Base(), new Inlay(), new Alone()];
for (const p of all) { p.handle?.(); console.log(p.order, p.suggest ? p.suggest(1) : "none", p.sync(1).length, p.suggest?.(0)); }
console.log((all[2] as Alone).n, all[0].sync(1)[0].owner === all[0]);
type Ctor = new () => Participant;
const ctors: Ctor[] = []; ctors.push(Base, Inlay, Alone); const made = ctors.map((c) => new c()); made.sort((a, b) => a.order - b.order);
console.log(made.map((p) => p.order + (typeof p.suggest)).join());
export {};
