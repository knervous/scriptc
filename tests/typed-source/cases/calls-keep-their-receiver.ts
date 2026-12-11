// Every way to call a method keeps its receiver (as tests/wasmgc-browser/fixtures/nonnull-method-call.ts).
class Counter {
  count = 1;
  add(by: number): number { this.count += by; return this.count; }
  maybe?(): string;
  label = (): string => `label ${this.count}`;
}
class Named extends Counter {
  override maybe(): string { return `named ${this.count}`; }
}
interface Handler { name: string; run?(x: number): string; size?: () => number }
const c = new Counter(), n: Counter = new Named();
console.log(c.add!(2), c.count);
console.log((c.add)!(1), c["add"]!(1), c.label!());
console.log(n.maybe!(), n.maybe?.(), c.maybe === undefined);
const h: Handler = { name: "h", run(x) { return `${this.name} ${x}`; }, size: () => 3 };
console.log(h.run!(4), h.size!(), h["run"]!(5));
const held: { counter?: Counter } = { counter: c };
console.log(held.counter!.add!(5), held.counter?.add!(1));
class Uses { private c = new Counter(); go(): number { return this.c.add!(1) + this.twice!(2); } twice(x: number): number { return x * this.c.count; } }
console.log(new Uses().go());
// An optional method of an interface, over class instances.
interface Computer { compute(x: number): number; computeAsync?(x: number): string }
class Slow implements Computer { private base = 10; compute(x: number): number { return this.base + x; } computeAsync(x: number): string { return `async ${this.base + x}`; } }
class Operation { private readonly computer: Computer; constructor(computer: Computer) { this.computer = computer; } run(x: number): string { return this.computer.computeAsync ? this.computer.computeAsync!(x) : `sync ${this.computer.compute!(x)}`; } }
console.log(new Operation(new Slow()).run(1));
// The other ways to call a literal's method keep its receiver too.
interface Runner { name: string; run?(x: number): string; stop(): string; next?: Runner }
const r: Runner = { name: "r", run(x) { return `${this.name} ${x}`; }, stop() { return `stop ${this.name}`; } };
const bare: Runner = { name: "bare", stop: () => "bare" };
let made = 0;
function make(): Runner { made++; return { ...r, name: `made${made}`, next: r }; }
console.log(r.run?.(1), bare.run?.(2), r["run"]?.(3), r["stop"](), r["run"]!(4), r.stop?.());
console.log(make().run?.(5), make()["stop"](), make().next?.run?.(6), make().next?.next?.run?.(7), made);
// Parentheses around the method, and a constant key.
const key = "run", stopKey = "stop" as const;
console.log((r.run)!(8), (r.stop)(), ((r["stop"]))(), (c.add)(1), (c["add"])(1), r[key]?.(9), r[stopKey](), r[key]!(10));
const none = undefined as Runner | undefined;
try { console.log((none?.stop)!()); } catch (e) { console.log(e instanceof TypeError); }
console.log(none?.stop!(), none?.run?.(1), (r.next)?.stop());
