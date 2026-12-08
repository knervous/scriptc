// Abstract properties implemented by fields of narrower types.
abstract class Base { abstract readonly name: string | undefined; abstract size: number | string; abstract get part(): Base | null; abstract readonly on: ((n: number) => void) | undefined;
  show(): string { const p = this.part; this.on?.(2); return (this.name ?? "?") + this.size + (p ? p.name : "-"); } grow(): void { if (typeof this.size === "number") this.size = this.size + 1; } }
class One extends Base { readonly name: string; size: number; readonly part: One; hits = 0; readonly on = (n: number): void => { this.hits += n; }; constructor(n: string) { super(); this.name = n; this.size = n.length; this.part = this; } }
class Two extends Base { readonly name = undefined; size = "s"; readonly part = null; readonly on = undefined; }
const one = new One("one"), all: Base[] = [one, new Two()];
for (const b of all) b.grow();
console.log(all.map((b) => b.show()).join(), one.size, one.part === one, one.hits, all[0]!.part === one);
abstract class Box<T> { abstract value: T; read(): T { return this.value; } }
class NBox extends Box<number | undefined> { value: number = 3; } const nb = new NBox(); const asBox: Box<number | undefined> = nb; asBox.value = 5; console.log(nb.value, nb.read());
