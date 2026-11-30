// Lazy scope structs (lazy-scopes.ts; off with SCRIPTC_NO_WASMGC_LAZY_SCOPES=1): a scope whose closures are all made on some paths
// keeps its captured variables in plain locals until a closure over it is made, which makes the struct from their
// current values; afterwards the struct holds them. Each case pins a way the two could disagree: writes before and
// after the making branch, a branch taken on some calls only, loops (fresh scope per iteration), early return,
// try/catch/finally, a throwing initializer, switch, labeled break, parameters, and the self-referencing arrow.
const log: string[] = [];

// The insert shape: only some branches make closures; the others read and write the same locals.
function insert(value: unknown, current: unknown): unknown {
  let text = "";
  let count = 0;
  if (typeof value === "string") { text = value; count++; return text + count; }
  if (typeof value === "function") {
    count = 10;
    const run = () => { count++; return (value as () => string)() + ":" + text + count; };
    text = "set";
    const r1 = run();
    count += 100;
    return r1 + "|" + run() + "|" + count;
  }
  if (Array.isArray(value)) {
    const fns = value.map(v => () => String(v) + text + count);
    text = "arr"; count = 7;
    return fns.map(f => f()).join(",") + "/" + count;
  }
  count = -1;
  return String(current) + text + count;
}
log.push(String(insert("s", 0)), String(insert(() => "f", 0)), String(insert([1, 2], 0)), String(insert(5, "cur")), String(insert("t", 1)));

// A making branch taken on some calls of the same function only; reads after the branch either way.
function sometimes(make: boolean, base: number): string {
  let x = base;
  let made: (() => number) | null = null;
  if (make) made = () => (x *= 2);
  x += 1;
  const a = made ? made() : -1;
  x += 1;
  return `${x}/${a}/${made ? made() : -1}/${x}`;
}
log.push(sometimes(true, 1), sometimes(false, 1), sometimes(true, 5));

// Loops: a loop body's scope is fresh every iteration (closures made on odd iterations only).
function loops(n: number): string {
  const fns: (() => string)[] = [];
  for (let i = 0; i < n; i++) {
    let v = i * 3;
    const tag = "t" + i;
    if (i % 2 === 1) fns.push(() => tag + ":" + (v += 1));
    v += 100;
    if (i % 2 === 1) fns.push(() => tag + "=" + v);
  }
  let w = 0;
  while (w < 3) {
    let acc = w;
    if (w > 0) { const f = () => acc++; fns.push(() => String(f()) + "," + acc); }
    acc += 10;
    w++;
  }
  return fns.map(f => f()).join(" ") + " | " + fns.map(f => f()).join(" ");
}
log.push(loops(4));

// A making statement in a loop of the function's own scope: the struct is made once and reused after.
function loopMakes(n: number): string {
  let total = 0;
  const fns: (() => number)[] = [];
  for (let i = 0; i < n; i++) { total += i; if (i > 1) fns.push(() => total); }
  total += 1000;
  return fns.map(f => f()).join(",") + ";" + total;
}
log.push(loopMakes(4), loopMakes(1));

// Early return before and after the making branch; try/catch/finally around it; a throwing initializer.
function early(k: number): string {
  let s = "s" + k;
  if (k === 0) return s;
  let f: (() => string) | undefined;
  try {
    if (k > 1) f = () => s + "!";
    if (k === 3) throw new Error("e" + s);
    s += "+";
  } catch (e) {
    s += "c" + (e as Error).message;
  } finally {
    s += "f";
  }
  return s + "|" + (f ? f() : "none");
}
log.push(early(0), early(1), early(2), early(3));
function throwing(fail: boolean): string {
  let a = "a";
  const make = (): string => { if (fail) throw new Error("init"); return "ok"; };
  try {
    if (a.length) { const v = make(); const g = () => a + v; a = "A"; return g(); }
  } catch (e) { a += (e as Error).message; }
  return a;
}
log.push(throwing(false), throwing(true));

// switch and labeled break.
function sw(k: number): string {
  let out = "o";
  const fns: (() => string)[] = [];
  switch (k) {
    case 1: fns.push(() => out + "1"); out += "a"; break;
    case 2: out += "b"; // falls through
    case 3: fns.push(() => out + "3"); out += "c"; break;
    default: out += "d";
  }
  outer: {
    if (k > 2) { fns.push(() => out + "L"); break outer; }
    out += "n";
  }
  return out + ":" + fns.map(f => f()).join(",");
}
log.push(sw(1), sw(2), sw(3), sw(9));

// Parameters captured on one path only; the parameter is written before and after.
function params(a: number, b: string, make: boolean): string {
  a += 1;
  const f = make ? () => b + a : null;
  a += 1; b += "!";
  return (f ? f() : "-") + "/" + a + b;
}
log.push(params(1, "x", true), params(1, "x", false));

// A nested block's scope, made lazily inside a loop's body.
function blocks(n: number): string {
  const out: (() => string)[] = [];
  for (let i = 0; i < n; i++) {
    {
      let inner = "in" + i;
      if (i !== 1) out.push(() => inner);
      inner += "'";
    }
  }
  return out.map(f => f()).join(",");
}
log.push(blocks(3));

// The self-referencing arrow made on one branch.
function selfRef(n: number, make: boolean): number {
  let k = n;
  if (make) {
    const fact = (m: number): number => (m <= 1 ? k : m * fact(m - 1));
    k += 1;
    return fact(3);
  }
  return k;
}
log.push(String(selfRef(2, true)), String(selfRef(2, false)));

// A member written before the first creation and read after it; the creation in either branch, reads after the merge.
function merge(first: boolean): string {
  let v = "w0";
  v += "+";
  let f: (() => string) | null = null;
  if (first) { f = () => v; v += "a"; } else { v += "b"; }
  const before = v;
  if (!first) { f = () => v + "!"; v += "c"; }
  v += "d";
  return `${before}|${v}|${f ? f() : "-"}`;
}
log.push(merge(true), merge(false));

for (const line of log) console.log(line);
