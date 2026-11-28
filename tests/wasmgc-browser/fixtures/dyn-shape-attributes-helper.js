// Objects with accessors and non-default attributes, read and written through the same property sites many times:
// their shapes are shared, so a site's cache sees one shape for many objects (each with its own getter closures),
// and an attribute change, a definition or a delete on one object must not leak into another's reads or writes.
const desc = (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); return d ? Object.keys(d).map((n) => `${n}=${typeof d[n] === "function" ? "fn" : d[n]}`).join(",") : "none"; };
// An untyped identity: what it answers is an untyped object (deletes of its keys type-check).
function mk(x) { return x; }
// Deletes through an untyped parameter (one named and one computed site).
function dropNamedC(o) { return delete o.c; }
function drop(o, k) { return delete o[k]; }
function inherit(proto) { const o = mk({}); Object.setPrototypeOf(o, proto); return o; }
const t = (f) => { try { return String(f()); } catch (e) { return e.name; } };
// Module code is strict: a refused write throws, and the writers count the refusals.
let refused = 0;
const readX = (o) => o.x, readY = (o) => o.y;
const writeX = (o, v) => { try { o.x = v; } catch (e) { refused++; if (!(e instanceof TypeError)) throw e; } };
const writeY = (o, v) => { try { o.y = v; } catch (e) { refused++; if (!(e instanceof TypeError)) throw e; } };
const strictWriteX = (o, v) => { o.x = v; return o.x; };
const refusals = () => { const n = refused; refused = 0; return `refused ${n}`; };

function proxy(seed) {
  let ex = seed, ey = seed * 2, log = 0;
  return {
    tag: "p" + seed,
    get x() { return ex; },
    set x(v) { ex = v; log++; },
    get y() { return ey; },
    set y(v) { ey = v * 10; log++; },
    get log() { return log; },
    set: (a, b) => { ex = a; ey = b; },
  };
}

export function accessors() {
  const out = [];
  const ps = [];
  for (let i = 0; i < 8; i++) ps.push(proxy(i));
  // One read site and one write site over every proxy: each object's own closures answer.
  for (let r = 0; r < 3; r++) for (let i = 0; i < ps.length; i++) { writeX(ps[i], readX(ps[i]) + 1); writeY(ps[i], i); }
  out.push(ps.map((p) => `${p.tag}:${readX(p)}/${readY(p)}/${p.log}`).join(" "));
  out.push(Object.keys(ps[0]).join(","), JSON.stringify(ps[3]), desc(ps[0], "x"), desc(ps[0], "tag"));
  ps[2].set(100, 200);
  out.push(readX(ps[2]), readY(ps[2]), readX(ps[1]));
  // A getter-only accessor: a write is ignored (sloppy) or a TypeError (strict); a data slot beside it still caches.
  const g = [];
  for (let i = 0; i < 6; i++) g.push({ a: i, get x() { return this.a * 3; } });
  for (let i = 0; i < g.length; i++) writeX(g[i], 99);
  out.push(g.map(readX).join(","), refusals(), t(() => strictWriteX(g[0], 5)), desc(g[1], "x"));
  // A data object of the same keys is a different shape: its own x is read and written as data.
  const d = { tag: "d", x: 1, y: 2, log: 0, set: null };
  for (let i = 0; i < 4; i++) { writeX(d, readX(d) + 1); writeX(ps[i], readX(ps[i]) + 1); }
  out.push(readX(d), readY(d), readX(ps[0]), readX(ps[3]));
  return out.join("\n");
}

export function definitions() {
  const out = [];
  const make = (i) => ({ x: i, y: i + 1, z: i + 2 });
  const os = [];
  for (let i = 0; i < 6; i++) os.push(make(i));
  // Warm the sites on the plain shape.
  for (let r = 0; r < 3; r++) for (const o of os) { writeX(o, readX(o) + 1); writeY(o, readY(o) + 1); }
  // One object's x becomes read-only, another's non-enumerable, a third's an accessor; the rest stay plain.
  Object.defineProperty(os[1], "x", { writable: false });
  Object.defineProperty(os[2], "x", { enumerable: false });
  let hits = 0;
  Object.defineProperty(os[3], "x", { get() { hits++; return 42; }, set(v) { hits += v; }, enumerable: true, configurable: true });
  Object.defineProperty(os[4], "w", { value: "hidden", enumerable: false });
  for (let r = 0; r < 3; r++) for (const o of os) writeX(o, readX(o) + 1);
  out.push(os.map((o) => readX(o)).join(","), hits, refusals());
  out.push(os.map((o) => Object.keys(o).join("")).join(" "));
  out.push(os.map((o) => JSON.stringify(o)).join(" "));
  out.push(t(() => strictWriteX(os[1], 0)), t(() => strictWriteX(os[0], 0)));
  out.push(desc(os[1], "x"), desc(os[2], "x"), desc(os[3], "x"), desc(os[4], "w"));
  // Two objects that took the same definitions share a shape again: both answer through the warmed sites.
  const a = make(10), b = make(20);
  for (const o of [a, b]) Object.defineProperty(o, "y", { enumerable: false, writable: false });
  for (let r = 0; r < 3; r++) for (const o of [a, b, os[0]]) { writeY(o, 7); writeX(o, readX(o) + readY(o)); }
  out.push(readX(a), readY(a), readX(b), readY(b), readX(os[0]), readY(os[0]), Object.keys(a).join(""), JSON.stringify(b), refusals());
  // Attributes back to the defaults: enumerable and writable again, order unchanged.
  Object.defineProperty(a, "y", { enumerable: true, writable: true });
  writeY(a, 5);
  out.push(Object.keys(a).join(""), readY(a), desc(a, "y"));
  // An accessor replaced by data, and data by an accessor, on objects of one shape.
  const c = proxy(50), e = proxy(60);
  Object.defineProperty(c, "x", { value: "data", writable: true });
  for (let r = 0; r < 2; r++) for (const o of [c, e]) writeX(o, readX(o) + "!");
  out.push(readX(c), readX(e), desc(c, "x"), Object.keys(c).join(","));
  // Seal and freeze after the attribute changes.
  const f = make(1);
  Object.defineProperty(f, "y", { enumerable: false });
  Object.freeze(f);
  writeX(f, 9);
  out.push(readX(f), Object.isFrozen(f), desc(f, "y"), t(() => strictWriteX(f, 1)), refusals());
  // Many objects defining the same hidden key: the hidden key stays out of every listing.
  const many = [];
  for (let i = 0; i < 10; i++) { const o = { id: i }; Object.defineProperty(o, "secret", { value: i * i, enumerable: false, writable: true }); o.after = -i; many.push(o); }
  for (const o of many) o.secret += 1;
  out.push(many.map((o) => `${Object.keys(o).join("")}:${o.secret}`).join(" "));
  const ks = [];
  for (const k in many[3]) ks.push(k);
  out.push(ks.join(","), Object.getOwnPropertyNames(many[3]).join(","), JSON.stringify({ ...many[4] }));
  return out.join("\n");
}

export function deletes() {
  const out = [];
  const os = [];
  for (let i = 0; i < 6; i++) os.push(mk({ a: i, b: i * 2, c: i * 3 }));
  const readC = (o) => o.c, readB = (o) => o.b;
  for (let r = 0; r < 3; r++) for (const o of os) { o.c = readC(o) + 1; }
  dropNamedC(os[1]);
  drop(os[2], "b");
  drop(os[3], "a");
  for (let r = 0; r < 2; r++) for (const o of os) { o.c = readC(o) + 1; }
  out.push(os.map((o) => `${Object.keys(o).join("")}=${readB(o)}/${readC(o)}`).join(" "));
  // A deleted key added again goes last.
  os[2].b = "again";
  out.push(Object.keys(os[2]).join(","), JSON.stringify(os[2]));
  // Delete of an accessor, and of a non-configurable property (refused).
  const p = mk(proxy(3));
  drop(p, "x");
  out.push(readX(p), Object.keys(p).join(","));
  writeX(p, 8);
  out.push(readX(p), desc(p, "x"), refusals());
  const q = mk({ k: 1, l: 2 });
  Object.defineProperty(q, "k", { configurable: false });
  out.push(t(() => drop(q, "k")), Object.keys(q).join(","), drop(q, "l"), Object.keys(q).join(","));
  // The last key deleted and added again, many times, through one site.
  const r = mk({ u: 1, v: 2 });
  for (let i = 0; i < 5; i++) { drop(r, "v"); r.v = i; }
  out.push(JSON.stringify(r));
  return out.join("\n");
}

export function protoChain() {
  const out = [];
  let reads = 0, writes = 0;
  const base = {
    get x() { reads++; return this.hidden * 2; },
    set x(v) { writes++; this.hidden = v; },
  };
  const kids = [];
  for (let i = 0; i < 6; i++) { const k = inherit(base); k.hidden = i; kids.push(k); }
  for (let r = 0; r < 3; r++) for (const k of kids) writeX(k, readX(k) + 1);
  out.push(kids.map(readX).join(","), reads, writes, Object.keys(kids[0]).join(","), Object.prototype.hasOwnProperty.call(kids[0], "x"));
  // An own data x on one child shadows the prototype accessor (defined, not assigned).
  Object.defineProperty(kids[2], "x", { value: "own", writable: true, enumerable: true, configurable: true });
  for (const k of kids) writeX(k, readX(k) + "?");
  out.push(kids.map(readX).join(","), Object.keys(kids[2]).join(","));
  // The prototype's accessor redefined as data: children that had none read the new value.
  Object.defineProperty(base, "x", { value: 7, writable: false, configurable: true });
  for (const k of kids) writeX(k, 1);
  out.push(kids.map(readX).join(","), refusals(), t(() => strictWriteX(kids[0], 1)));
  // A read-only data property on the prototype refuses a child's assignment (no own key is created).
  const ro = inherit(Object.defineProperty({}, "y", { value: "proto", writable: false }));
  writeY(ro, "child");
  out.push(readY(ro), Object.keys(ro).length, refusals());
  return out.join("\n");
}

export function order() {
  const out = [];
  const o = { b: 1, a: 2 };
  Object.defineProperty(o, "c", { get: () => 3, enumerable: true, configurable: true });
  o[2] = "two"; o[1] = "one";
  Object.defineProperty(o, "d", { value: 4, enumerable: false, configurable: true, writable: true });
  o.e = 5;
  Object.defineProperty(o, "b", { enumerable: false });
  Object.defineProperty(o, "b", { enumerable: true });
  out.push(Object.keys(o).join(","), Object.getOwnPropertyNames(o).join(","), JSON.stringify(o), Object.entries(o).map((e) => e[0] + e[1]).join(","));
  const ks = [];
  for (const k in o) ks.push(k);
  out.push(ks.join(","), JSON.stringify(Object.assign({}, o)), JSON.stringify({ ...o }));
  return out.join("\n");
}

export function absent() {
  const out = [];
  // A read site that misses on objects of one shape (the key is nowhere on the default prototype chain), then
  // meets objects of that shape that have the key on their own prototype, or a builtin's name.
  const readFlag = (o) => o.flag, readToString = (o) => typeof o.toString;
  const os = [];
  for (let i = 0; i < 6; i++) os.push({ id: i, kind: "a" });
  let n = 0;
  for (let r = 0; r < 3; r++) for (const o of os) if (readFlag(o) === undefined) n++;
  const withProto = inherit({ flag: "inherited" });
  withProto.id = 9; withProto.kind = "b";
  out.push(n, readFlag(withProto), readFlag(os[0]), readToString(os[1]), readToString(os[2]));
  os[3].flag = "own";
  out.push(os.map(readFlag).join(","));
  Object.setPrototypeOf(os[4], { flag: "late" });
  out.push(os.map(readFlag).join(","), readFlag(os[5]));
  return out.join("\n");
}
