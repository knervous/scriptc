// @native-only: the engine lane keeps an adapter per conversion, and each counts as a function of its own
// @hits: ^\$clo\.as\.
// Functions with fewer parameters, or a result nobody takes, in slots that pass more: which function runs, what it shares with its maker, who it is
// (`===`), what it returns and throws, and functions the compiler cannot see coming.
interface Context { width: number; time: number }
interface Binding { update: ((context: Context) => void) | undefined; label: string }
type Listener = (event: string, count: number) => void;
const trace: string[] = [], context: Context = { width: 3, time: 1 };

// The slot's function shares its maker's variables with the maker's other functions.
function plain(name: string, other: boolean): Binding & { read: () => number; reset: () => void } {
  let updates = 0; const seen: number[] = [];
  const update = (): void => { updates++; seen.push(updates); trace.push(name + updates); };
  const wide = (c: Context): void => { updates += c.width; trace.push(name + "w" + updates); };
  return { update: other ? wide : update, label: name, read: () => updates * 100 + seen.length, reset: () => { updates = 0; } };
}
function pair(a: Binding, b: Binding): Binding {
  const update = a.update !== undefined || b.update !== undefined ? (c: Context): void => { if (a.update !== undefined) a.update(c); if (b.update !== undefined) b.update(c); } : undefined;
  return { update, label: a.label + b.label };
}
const first = plain("a", false), second = plain("b", true), none: Binding = { update: undefined, label: "-" };
const list: Binding[] = [first, second, pair(first, second), pair(first, none), pair(none, none), none];
for (let round = 0; round < 3; round++) { for (const b of list) b.update?.(context); if (round === 1) first.reset(); }
console.log(trace.join(" "), first.read(), second.read(), list.map((b) => typeof b.update).join());

// Identity: the function in a wider slot is the same function.
const beep = (): void => { trace.push("beep"); }, counted = (event: string): number => { trace.push(event); return event.length; };
const asListener: Listener = beep, again: Listener = beep, taken: Listener = counted;
const listeners: Listener[] = [asListener, taken];
console.log(asListener === again, (asListener as unknown) === beep);
trace.length = 0; for (const l of listeners) l("x!", 2);
console.log(trace.join());
function made(tag: string): () => string { let n = 0; return () => tag + ++n; }
const one = made("one"), slotA: (n: number) => string = one, slotB: (n: number, m: number) => string = one, slotC: (n: number, m: number) => string = slotA;
console.log(slotA(1), slotB(1, 2), slotC(3, 4), one(), (slotA as unknown) === slotB, (slotC as unknown) === one);

// Chosen at run time, assigned again, or handed in from elsewhere.
function pick(which: number, given: () => void): Listener { let f: () => void = beep; if (which === 1) f = given; else if (which === 2) f = () => { trace.push("local" + which); }; return f; }
trace.length = 0; for (let i = 0; i < 4; i++) pick(i, () => { trace.push("given" + i); })("e", i);
const table: (() => void)[] = [beep, () => { trace.push("t1"); }, made("t") as () => void]; const wideTable: Listener[] = table.map((f) => f); for (const f of wideTable) f("e", 0);
console.log(trace.join());

// Methods, `this`, errors, and untyped callers.
class Counter { n = 0; readonly bump = (): number => ++this.n; add(): number { return (this.n += 10); } }
const counter = new Counter(), bound: (by: number) => number = counter.bump, method: { add: (by: number) => number; n: number } = { n: 5, add: () => 7 };
console.log(bound(1), bound(2), counter.n, method.add(1), counter.add());
const fail = (): never => { throw new Error("no " + trace.length); }, failing: Listener = fail;
try { failing("e", 1); } catch (e) { console.log((e as Error).message); }
const open: any = asListener; trace.length = 0; open("u", 1); open(); console.log(trace.join(), open === beep, typeof open, open.length);
const later: ((ok: boolean) => void)[] = []; let settled = 0; const settle = (): void => { settled++; }; later.push(settle, settle); later.forEach((f) => f(true)); console.log(settled);
