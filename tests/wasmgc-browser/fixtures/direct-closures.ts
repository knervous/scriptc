// Closures nothing keeps are called as plain functions that take the captured values: local functions that are only
// called, closures passed to a function that only calls them, and closures a function keeps on one path only. Each case
// here is one where a value read at the call could differ from the binding the closure would have read.
const log: string[] = [];
const say = (...parts: unknown[]): void => { log.push(parts.map((p) => String(p)).join(" ")); };

// A captured binding the creating function changes between calls.
function cursor(data: number[]): string {
  let at = 0;
  const next = (scale: number): number => data[at]! * scale;
  const a = next(1);
  at += 2;
  const b = next(10);
  at = 1;
  return `${a} ${b} ${next(100)}`;
}
say("cursor", cursor([1, 2, 3]));

// A closure that writes what it captures, or whose neighbour does.
function counter(n: number): string {
  let sum = 0, calls = 0;
  const add = (x: number): void => { sum += x; calls++; };
  const total = (): number => sum * 2;
  for (let i = 0; i < n; i++) add(i);
  const before = total();
  add(100);
  return `${before} ${total()} ${calls}`;
}
say("counter", counter(5));
function neighbour(): string {
  let state = 1;
  const bump = (): number => { state *= 3; return state; };
  const both = (x: number): string => `${x}:${state}:${bump()}:${state}`;
  const first = both(1);
  state = 5;
  return `${first} ${both(2)}`;
}
say("neighbour", neighbour());

// Recursion, with captures, and two functions that call each other.
function sumTo(n: number, k: number): number {
  function go(i: number): number { return i >= n ? 0 : i * k + go(i + 1); }
  return go(0);
}
const walk = (depth: number, fan: number): number => {
  const count = (d: number): number => { let c = 1; if (d > 0) for (let i = 0; i < fan; i++) c += count(d - 1); return c; };
  return count(depth);
};
function parity(n: number, step: number): string {
  function even(x: number): boolean { return x <= 0 ? x === 0 : odd(x - step); }
  function odd(x: number): boolean { return x <= 0 ? false : even(x - step); }
  return `${even(n)} ${odd(n)}`;
}
say("recursion", sumTo(5, 3), walk(3, 2), parity(8, 1), parity(7, 1), parity(8, 2));

// A binding read before its initialization still throws there, and only there.
function early(when: boolean): string {
  const read = (): string => late.toUpperCase();
  try { if (when) return read(); } catch (e) { return (e as Error).name; }
  const late = "late";
  return read();
}
say("early", early(false), early(true));

// Loop bindings: each iteration has its own.
function loops(xs: number[], ys: number[]): string {
  const out: string[] = [], kept: (() => number)[] = [];
  for (const x of xs) out.push(String(ys.find((y) => y > x) ?? -1));
  for (let i = 0; i < xs.length; i++) {
    const at = (d: number): number => xs[(i + d) % xs.length]!;
    out.push(`${at(0)}${at(1)}`);
    kept.push(() => i * 10);
    if (ys.some((y) => y === i)) i++;
  }
  return `${out.join()} | ${kept.map((f) => f()).join()}`;
}
say("loops", loops([1, 2, 5], [3, 1, 4]));

// A function that calls its callback on one path and keeps it on another.
type Command = (sink: number[]) => void;
class Recorder {
  kept: Command[] | null = null;
  readonly sink: number[] = [];
  refused = 0;
  protected run(command: Command): void {
    const kept = this.kept;
    if (kept !== null) { kept.push(command); return; }
    try { command(this.sink); } catch (error) { this.refused++; throw error; }
  }
  set(index: number, id: number): void { this.run((s) => { s.push(index * 100 + id); }); }
  fail(why: string): void { this.run((s) => { s.push(-1); throw new Error(why + s.length); }); }
}
class Loud extends Recorder { twice(k: number): void { this.run((s) => { s.push(-k); }); this.run((s) => { s.push(k); }); } }
const now = new Loud(), later = new Loud();
later.kept = [];
for (let i = 0; i < 3; i++) { now.set(i, 7); later.set(i, 8); now.twice(i); later.twice(i); }
try { now.fail("no "); } catch (e) { say("fail", (e as Error).message, now.refused); }
const replayed: number[] = [];
for (const c of later.kept) c(replayed);
for (const c of later.kept) c(replayed);
say("recorder", now.sink.join(), later.sink.length, later.kept.length, replayed.join(), later.kept[0] === later.kept[0], later.kept[0] === later.kept[1]);

// A kept closure over a binding changed afterwards sees the change.
function keeps(list: (() => string)[], add: (f: () => string, now: boolean) => void): string {
  let name = "first";
  const hold = (f: () => string, call: boolean): void => { if (call) { say("called", f()); return; } list.push(f); };
  hold(() => name + "!", true);
  hold(() => name + "?", false);
  name = "second";
  add(() => name, false);
  hold(() => name + ".", true);
  return list.map((f) => f()).join();
}
const held: (() => string)[] = [];
say("keeps", keeps(held, (f) => { held.push(f); }));

// A local function that makes a closure over the same binding: the inner one sees later changes.
function makers(xs: number[]): string {
  let total = 1;
  const make = (k: number): (() => number) => { let own = k; return () => { own += total; return own; }; };
  const label = (k: number): string => xs.map((x) => `${x + k + total}`).join("");
  const f = make(1), first = f(), early = label(1);
  total += 10;
  const g = make(2);
  return `${first} ${f()} ${g()} ${early} ${label(1)}`;
}
say("makers", makers([1, 2]));

// Identity, function values seen from outside, and a callback read twice.
function register(set: Set<() => number>, seed: number): string {
  const one = (): number => seed;
  set.add(one); set.add(one); set.add((): number => seed);
  return `${set.size} ${set.has(one)} ${one()}`;
}
const twice = (f: (x: number) => number, g: (x: number) => number): string => `${f(1)} ${f === g} ${g(2)}`;
function same(k: number): string { const f = (x: number): number => x + k; return `${twice(f, f)} / ${twice((x) => x * k, (x) => x - k)}`; }
say("identity", register(new Set(), 4), same(3));

// An environment made only where the closure is.
let made = 0;
function slow(key: string, limit: number, sink: (() => string)[]): number {
  if (key.length > limit) return key.length;
  made++;
  const tag = key + "#";
  sink.push(() => tag + limit + key);
  return -1;
}
const sinks: (() => string)[] = [];
for (const k of ["abc", "a", "abcdef", ""]) say("slow", slow(k, 2, sinks));
say("slow kept", made, sinks.map((f) => f()).join());

// Several closures that share an environment, made after an early return, in one branch, in a loop, in a try.
const wanted = new Map<string, string>();
function request(name: string, old: string | undefined, next: string | undefined, limit = 3): number {
  if (old === next) return 0;
  let tries = 0;
  if (next === undefined) { wanted.delete(name); return -1; }
  wanted.set(name, next);
  const current = (): boolean => wanted.get(name) === next && tries < limit;
  sinks.push(() => (current() ? `${name}=${next}` : `${name} dropped`), () => { tries += 2; return `${name}${tries}`; });
  return 1;
}
say("request", request("a", "x", "x"), request("a", "x", "y"), request("b", undefined, undefined), request("b", "p", undefined), request("c", undefined, "z"));
wanted.set("a", "other");
say("request later", sinks.slice(-4).map((f) => f()).join(), sinks.slice(-4).map((f) => f()).join(), sinks.slice(-4).map((f) => f()).join());
function branches(mode: number, name: string): string {
  const id = name + mode, made: (() => string)[] = [];
  if (mode === 0) return id;
  if (mode === 1) { for (let i = 0; i < 2; i++) { const at = i * 10; made.push(() => id + at + name, () => name + i); } }
  else try { const bad = mode > 2; made.push(() => id + bad, () => name + mode); if (bad) throw new Error(id); } catch (e) { return `${(e as Error).message} ${made.map((f) => f()).join()}`; }
  return made.map((f) => f()).join();
}
say("branches", branches(0, "n"), branches(1, "n"), branches(2, "n"), branches(3, "n"));

// Several closures over the same bindings, one of them kept.
function mixed(xs: number[], lo: number, hi: number): string {
  const inside = (x: number): boolean => x >= lo && x <= hi;
  const n = xs.filter((x) => inside(x)).length, s = xs.reduce((acc, x) => acc + (inside(x) ? x : 0), 0);
  const describe = (): string => `${lo}..${hi}`;
  sinks.push(describe);
  lo = 0;
  return `${n} ${s} ${describe()} ${xs.filter((x) => inside(x)).length}`;
}
say("mixed", mixed([1, 2, 3, 4, 5, 6], 3, 5), sinks[sinks.length - 1]!());

// Callbacks through more than one function, a captured parameter with a default, optional and nullable captures.
const each = (xs: number[], f: (x: number, i: number) => void): void => { xs.forEach((x, i) => { f(x, i); }); };
const deep = (xs: number[], f: (x: number) => number): number[] => xs.map((x) => f(x));
function through(xs: number[], by = 2, name?: string, gap: number | null = null): string {
  const out: string[] = [];
  each(xs, (x, i) => { out.push(`${x * by}${name ?? "-"}${gap === null ? "n" : gap + i}`); });
  return out.join() + " " + deep(xs, (x) => x * by + (gap ?? 0)).join();
}
say("through", through([1, 2]), through([1, 2], 3, "k", 5));

// `this` in an arrow, in a method called through a callback, and a generator beside them.
class Scale {
  factor = 3;
  apply(xs: number[]): number[] { return xs.map((x) => x * this.factor); }
  nested(xs: number[]): number { const by = (x: number): number => x * this.factor; this.factor = 4; return xs.reduce((a, x) => a + by(x), 0); }
}
function* pairs(xs: number[], k: number): Generator<string> { const show = (x: number): string => `${x}/${k}`; for (const x of xs) { yield show(x); k++; } }
say("this", new Scale().apply([1, 2]).join(), new Scale().nested([1, 2]), [...pairs([5, 6], 1)].join());

async function later1(xs: number[], ms: number): Promise<string> {
  let n = 0;
  const label = (x: number): string => `${x}@${n}/${ms}`;
  const a = label(1);
  await Promise.resolve();
  n = 9;
  const b = label(2);
  const all = await Promise.all(xs.map(async (x) => { await null; return x + n; }));
  return `${a} ${b} ${all.join()}`;
}
void later1([1, 2], 7).then((s) => { say("async", s); console.log(log.join("\n")); });
