// A function literal is a new function each time it is evaluated, captures or not: two components that each add `() => { n++; }` to a
// list of handlers have added two, and removing one leaves the other. A declared function stays one, and so does a literal
// evaluated once. (literal-functions.ts: which literals without captures get an object of their own per evaluation.)
// @hits(native, native-any, production): ^\$fnval\.new\.
type Tick = () => void; type Listener = (event: string, count: number) => void;
let n = 0;
const ticks = new Set<Tick>(), wides = new Set<Listener>(), untyped = new Set<any>(), list: Tick[] = [], wideList: Listener[] = [];
function useTick(): () => boolean { const f = (): void => { n++; }; ticks.add(f); return () => ticks.delete(f); }
function useWide(): () => boolean { const f = (): void => { n++; }; const w: Listener = f; wides.add(w); return () => wides.delete(w); }
function useUntyped(): () => boolean { const f = (): void => { n++; }; untyped.add(f); return () => untyped.delete(f); }
const offs = [useTick(), useTick(), useWide(), useWide(), useUntyped(), useUntyped()];
console.log("sizes", ticks.size, wides.size, untyped.size);
for (const f of ticks) f(); for (const f of wides) f("", 0); for (const f of untyped) f(); console.log("ran", n);
console.log("off", offs[0]!(), ticks.size, offs[1]!(), ticks.size, offs[2]!(), wides.size, offs[4]!(), untyped.size, offs[4]!(), untyped.size);

// In a loop of the module's own code, and evaluated there once.
for (let i = 0; i < 2; i++) { list.push(() => {}); wideList.push(() => {}); }
console.log("loop", list[0] === list[1], list[0]! === list[1]!, wideList[0] === wideList[1], wideList[0]! === wideList[1]!, list.indexOf(list[1]!), wideList.indexOf(wideList[1]!));
const once = (): void => {}; const again: Tick[] = []; for (let i = 0; i < 2; i++) again.push(once); console.log("once", again[0] === again[1], again[1] === once);

// Where a literal can stand.
function make(): Tick { return () => {}; } function makeAny(): any { return () => {}; } function makeOld(): Tick { return function named(): void {}; }
function declared(): Tick { function inner(): void { n++; } const a: Tick = inner, b: Tick = inner; if (a !== b) throw new Error("one declaration, two functions"); return inner; }
function top(): void {} function getTop(): Tick { return top; }
console.log("makers", make() === make(), makeAny() === makeAny(), makeOld() === makeOld(), declared() === declared(), getTop() === getTop());
function byDefault(f: Tick = () => {}): Tick { return f; } console.log("default", byDefault() === byDefault(), byDefault(once) === byDefault(once));
class Slot { f: Tick | null = null; readonly own = (): void => { n++; }; get(): Tick { this.f ??= () => {}; return this.f; } method(): void {} }
const p = new Slot(), q = new Slot(); console.log("slot", p.get() === p.get(), p.get() === q.get(), p.own === p.own, p.own === q.own);
function choice(c: boolean): Tick { return c ? () => { n++; } : () => { n--; }; } console.log("choice", choice(true) === choice(true), choice(true) === choice(false));
interface Handlers { on: Tick; off?: Tick } function handlers(): Handlers { return { on: () => {}, off() { n++; } }; }
{ const a = handlers(), b = handlers(); console.log("record", a.on === b.on, a.off === b.off, a.on === a.on, a.off === a.off); }
function later(): () => Promise<number> { return async () => 1; } function many(): () => Generator<number> { return function* () { yield 1; }; }
console.log("async", later() === later(), "generator", many() === many());

// Each has its own properties, and runs its own code.
function tag(f: any, name: string): any { f.tag = name; return f; } function tagged(name: string): any { return tag((x: number): number => x + 1, name); }
{ const a = tagged("a"), b = tagged("b"); console.log("properties", a.tag, b.tag, a(1), b(2), a.name === b.name, a.length); }
const bySteps = [3, 1, 2]; for (let i = 0; i < 2; i++) bySteps.sort((a, b) => a - b); console.log("helpers", bySteps.join(), bySteps.map((x) => x * 2).join(), bySteps.some((x) => x > 2));
// Keys of maps, and a listener of the page.
const calls = new Map<Tick, number>(), weak = new WeakSet<Tick>(); for (let i = 0; i < 3; i++) { const f = (): void => {}; calls.set(f, i); weak.add(f); } console.log("keys", calls.size, [...calls.values()].join());
const target = new EventTarget(); let events = 0; const listen = (): (() => void) => { const f = (): void => { events++; }; target.addEventListener("tick", f); return () => target.removeEventListener("tick", f); };
const stop = [listen(), listen()]; target.dispatchEvent(new Event("tick")); stop[0]!(); target.dispatchEvent(new Event("tick")); stop[1]!(); target.dispatchEvent(new Event("tick")); console.log("page", events);
