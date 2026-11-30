// Chained scope environments (scope-env.ts; off with SCRIPTC_NO_WASMGC_SHARED_ENVS=1): a closure over its creator's scope and
// the creator's own captures runs on the creator's scope struct, which links to the creator's environment; one over
// only its creator's captures runs on the creator's environment. Each case pins what a chain must preserve:
// writes shared between siblings and levels, per-iteration bindings, escape, recursion, identity, the forms that
// keep their own environment (two scopes, header and catch bindings), defaults, arguments and class members.
// (closure-envs-helper.js: the same in untyped JavaScript; closure-envs-async.ts: across suspension.)
import { untypedChains } from "./closure-envs-helper.js";

// Three levels: each level's closures see writes made at every other level, after the creators returned.
function level1(a: number) {
  let x = a * 10;
  const level2 = (b: number) => {
    let y = b + x;
    const bump = () => { x += 1; y += 100; return x + y; };
    const read = () => `${a}/${x}/${y}`;
    const setX = (v: number) => { x = v; };
    return { bump, read, setX };
  };
  const peekX = () => x;
  return { level2, peekX };
}
const l1 = level1(2);
const p = l1.level2(5), q = l1.level2(7);
console.log(p.read(), q.read(), p.bump(), q.read(), p.read());
p.setX(-3);
console.log(l1.peekX(), q.read(), q.bump(), p.read(), l1.peekX());

// An IIFE over only its creator's captures, making closures over its own local and the outer ones (the row shape).
function makeRow(row: { id: number; label: string }, pick: (id: number) => string, sel: { current: number }) {
  const id = row.id;
  return (() => {
    let el = `row${id}`;
    const onPick = () => pick(id);
    const label = () => row.label;
    const className = () => (sel.current === id ? "danger" : "") + ":" + el;
    const rename = (s: string) => { el = s; row.label = s.toUpperCase(); };
    return [onPick, label, className, rename] as const;
  })();
}
const selection = { current: 2 };
const picked: string[] = [];
const rows = [1, 2, 3].map(i => makeRow({ id: i, label: "l" + i }, id => { picked.push("p" + id); return "picked " + id; }, selection));
console.log(rows.map(r => r[0]() + "|" + r[1]() + "|" + r[2]()).join(" "));
rows[0]![3]("one"); selection.current = 1;
console.log(rows.map(r => r[1]() + "|" + r[2]()).join(" "), picked.join(","));

// Per-iteration bindings: a loop body's scope is fresh each iteration and links to the same enclosing environment.
function loops(base: number) {
  let total = 0;
  const run = () => {
    const fns: (() => number)[] = [];
    for (let i = 0; i < 4; i++) {
      const k = i * base;
      let t = 0;
      fns.push(() => (t += k + total), () => t);
    }
    // A for-header binding with an outer capture keeps its own per-iteration binding.
    for (let j = 0; j < 3; j++) fns.push(() => j * 1000 + total);
    let w = 0;
    while (w < 2) { const v = w * 7; fns.push(() => v + total); w++; }
    return fns;
  };
  const setTotal = (v: number) => { total = v; };
  return { run, setTotal };
}
const lp = loops(3);
const fs1 = lp.run();
console.log(fs1.map(f => f()).join(","));
lp.setTotal(1);
console.log(fs1.map(f => f()).join(","));

// A closure over two scopes of its creator (a block's and the function's) keeps an environment of its own.
function twoScopes(n: number) {
  let outer = n;
  const out: (() => string)[] = [];
  {
    let inner = n * 2;
    out.push(() => `${outer}-${inner}-${n}`, () => { outer++; inner++; return "w"; });
  }
  const g = () => { outer += 10; return outer; };
  out.push(() => String(g()));
  return out;
}
const ts = twoScopes(4);
console.log(ts[0]!(), ts[1]!(), ts[0]!(), ts[2]!(), ts[0]!());

// Single-member scopes, and a single captured parameter.
function single(v: string) {
  const only = () => v;
  const write = (s: string) => { v = s; };
  return { only, write };
}
const sg = single("a");
sg.write("b");
console.log(sg.only());

// Recursion: every activation has its own scope and links to its own environment.
function rec(depth: number, acc: (() => string)[], tag: string): (() => string)[] {
  let here = `${tag}${depth}`;
  const mk = () => {
    const sub = () => here + "<" + tag + ">" + depth;
    acc.push(sub);
    here += "'";
  };
  mk();
  if (depth > 0) rec(depth - 1, acc, tag + "+");
  return acc;
}
console.log(rec(3, [], "t").map(f => f()).join(" "));

// Identity: one creation is one value; two creations are two values.
function idents() {
  let c = 0;
  const make = () => { const f = () => ++c; return f; };
  const a = make(), b = make();
  const same = (x: () => number) => x === a;
  return [a === a, a === b, same(a), same(b), a(), b(), c].join(",");
}
console.log(idents());

// try/catch: a closure over the catch binding and a block local, and one over an outer local only.
function caught(msg: string) {
  let outer = "o";
  const fns: (() => string)[] = [];
  try {
    const inTry = msg + "!";
    fns.push(() => inTry + outer);
    throw new Error(msg);
  } catch (e) {
    const local = "L";
    fns.push(() => (e as Error).message + local + outer);
    outer = "O";
  } finally {
    fns.push(() => "fin" + outer);
  }
  return fns.map(f => f()).join(" ");
}
console.log(caught("boom"));

// Default parameters closing over earlier parameters (`arguments`: closure-envs-helper.js).
function defaults(a: number, get = () => a, set = (v: number) => { a = v; }) {
  const inner = () => a * 2;
  set(a + 1);
  return [get(), inner(), a].join(",");
}
console.log(defaults(5), defaults(1, () => -1));

// Class field initializers and methods capturing `this` and the method's locals.
let made = 0;
class Counter {
  n = 0;
  prefix: string;
  constructor(prefix: string) { this.prefix = prefix; }
  inc = () => { this.n++; made++; return this.prefix + this.n + "/" + made; };
  read() {
    let reads = 0;
    const r = () => { reads++; return this.prefix + this.n + "#" + made + "r" + reads; };
    const again = () => r() + "|" + reads;
    return again;
  }
}
const c1 = new Counter("c"), c2 = new Counter("d");
const r1 = c1.read();
console.log(c1.inc(), c1.inc(), c2.inc(), r1(), r1(), c2.read()(), made);

// Four levels: the innermost closure captures from every ancestor at once, and writes at each level are seen by its siblings.
function lv1(a: number) {
  let w = a;
  return (b: number) => {
    let x = b;
    return (c: number) => {
      let y = c;
      return (d: number) => {
        let z = d;
        const all = () => `${w},${x},${y},${z}`;
        const bumpAll = () => { w += 1000; x += 100; y += 10; z += 1; };
        const bumpOuter = () => { w -= 1; };
        return { all, bumpAll, bumpOuter };
      };
    };
  };
}
const deep = lv1(1)(2)(3);
const d1 = deep(4), d2 = deep(5);
d1.bumpAll(); d2.bumpOuter();
console.log(d1.all(), d2.all());

// Closures stored on objects survive their creator; every call of the creator gets a fresh chain.
const registry: { tag: string; read: () => string; write: (v: number) => void }[] = [];
function register(tag: string, start: number): void {
  let n = start;
  const holder = { tag, read: () => "", write: (v: number) => { n = v; } };
  holder.read = () => `${holder.tag}:${n}:${start}`;
  registry.push(holder);
}
for (let i = 0; i < 50; i++) register("r" + i, i);
registry[3]!.write(-3); registry[40]!.write(400);
console.log(registry[0]!.read(), registry[3]!.read(), registry[40]!.read(), registry[49]!.read());

console.log(untypedChains());
