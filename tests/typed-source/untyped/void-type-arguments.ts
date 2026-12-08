// Type arguments bound to void: the positions stay, in function values too.
type Eq<T> = (a: T, b: T) => boolean;
const strict: Eq<any> = (a, b) => a === b;
class D<T, C = void> { v: T | undefined; readonly eq: Eq<T>; readonly f: () => T; had = false;
  constructor(f: () => T, eq: Eq<T>) { this.f = f; this.eq = eq; }
  get(): T { const old = this.v; this.v = this.f(); const changed = !this.had || !(this.eq(old!, this.v)); this.had = true; runs.push(String(changed)); return this.v; } }
const runs: string[] = [];
const a = new D<number>(() => 3, strict), b = new D<void>(() => { runs.push("b"); }, strict), c = new D<string>(() => "s" + runs.length, (x, y) => x === y);
a.get(); a.get(); b.get(); b.get(); c.get(); c.get(); console.log(runs.join(), b.get() === undefined);
const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
const now = (): Promise<void> => new Promise((resolve) => resolve());
await wait(1); await now(); await new Promise<void>((r, no) => { if (runs.length < 0) no(new Error("x")); r(); });
const fns: ((v: void, n: number) => string)[] = [(v, n) => String(v) + n]; console.log(fns[0]!(undefined, 4));
const on = (f: (e: void) => void): void => { f(); f(undefined); }; on(() => { runs.push("on"); }); on((e) => { runs.push(String(e)); }); console.log(runs.slice(-4).join());
