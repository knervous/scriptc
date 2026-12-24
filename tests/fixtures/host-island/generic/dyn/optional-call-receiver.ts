// An optional call of a function held in a member passes the holder as `this`, where the function reads it.
interface Hook { n: number; run?: (by: number) => number; other?: () => void }
const a: Hook = { n: 3, run(by) { return this.n * by; } };
const b: Hook = { n: 4, run: function (this: Hook, by: number) { return this.n + by; } };
const c: Hook = { n: 5 };
console.log(a.run?.(2), b.run?.(2), c.run?.(2));
class Emitter { count = 0; onFire: ((n: number) => void) | null = null; fire(): void { this.count++; this.onFire?.(this.count); } }
const e = new Emitter(); e.fire(); e.onFire = (n) => console.log('fired', n); e.fire();
