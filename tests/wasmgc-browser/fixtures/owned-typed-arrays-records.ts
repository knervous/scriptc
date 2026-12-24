// Records, tuples and lists of typed arrays made for one caller: every array in them is freed with the local that holds the record,
// and none that something else still reads (backend/wasmgc/owned-bytes.ts). After each case many arrays of the same sizes are made
// and filled, so storage freed too early is handed out again before it is read; the loop at the end runs out of memory if the arrays
// are not freed at all.
let sunk = 0;
function sink(a: Float32Array): void { sunk += a[0]! === -777 ? 1 : 0; }
function churn(): void { for (let n = 0; n < 24; n++) for (const s of [2, 4, 8, 16, 32, 64]) { const junk = new Float32Array(s); junk.fill(-777); sink(junk); } }
function sum(a: Float32Array | Uint16Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * (i + 1); return s; }
function show(name: string, ...values: (number | string | boolean)[]): void { console.log(name, values.join(" ")); }
function ramp(n: number, k: number): Float32Array { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = i * k; return a; }

interface Mesh { positions: Float32Array; normals: Float32Array | null; indices: Uint16Array; count: number }
/** Made in locals, some of them only under a condition. */
function box(n: number, lit: boolean): Mesh {
  const positions = ramp(n, 2), indices = new Uint16Array(n); let normals: Float32Array | null = null;
  for (let i = 0; i < n; i++) indices[i] = n - i;
  if (lit) normals = ramp(n, 3);
  return { positions, normals, indices, count: n };
}
/** Made in the literal, through a function, and in a local that holds the record. */
function plane(n: number): Mesh { return { positions: ramp(n, 4), normals: n > 8 ? new Float32Array(n).fill(1) : null, indices: new Uint16Array([1, 2, 3]), count: n }; }
function shifted(n: number): Mesh { const mesh: Mesh = { positions: ramp(n, 5), normals: null, indices: new Uint16Array(n).fill(2), count: 1 }; churn(); return mesh; }
function maybe(n: number): Mesh | null { if (n < 0) return null; const positions = ramp(n, 6); churn(); return { positions, normals: positions, indices: new Uint16Array(2), count: n }; }
function measure(m: Mesh): number { churn(); return sum(m.positions) + (m.normals ? sum(m.normals) : 0) + sum(m.indices) + m.count; }
function measured(m: Mesh | null): number { return m ? measure(m) : -1; }

function meshes(): void {
  const a = box(16, true), b = box(16, false), c = plane(16), d = plane(4), e = shifted(8), f = maybe(8), g = maybe(-1);
  churn();
  show("meshes", measure(a), measure(b), measure(c), measure(d), measure(e), measured(f), measured(g), measured(maybe(4)), measure(plane(8)));
  const { positions, normals, count } = box(8, true), points = a.positions, head = points.subarray(0, 4);
  churn();
  show("fields", sum(positions), normals ? sum(normals) : 0, count, sum(points), sum(head), e.positions.length, f?.count ?? 0);
}

/** Through optional chaining: a member read, a member that goes on, a call on it, a chain on a temporary. */
function chained(n: number): void {
  const m = maybe(n), points = m?.positions, first = m?.positions[1] ?? -1, size = maybe(n)?.positions.length ?? -2, part = maybe(n)?.positions.subarray(1, 3);
  churn();
  show("chained", points ? sum(points) : "none", first, size, part ? sum(part) : "none", maybe(n + 1)?.normals?.length ?? -3);
}

/** A returned array that a record made here has too, and a record of which one array is returned. */
function measuredFirst(n: number): Float32Array { const positions = ramp(n, 2), m: Mesh = { positions, normals: ramp(n, 1), indices: new Uint16Array(n), count: n }; sunk += measure(m) > 0 ? 1 : 0; return positions; }
function onlyNormals(n: number): Float32Array { const m = box(n, true); churn(); return m.normals!; }
/** One of several records, one of two arrays in a record. */
function oneOf(n: number): Mesh { const a = box(8, true), b = plane(8), indices = new Uint16Array(2); churn(); if (n === 0) return a; if (n === 1) return b; return { positions: n === 2 ? a.positions : ramp(4, 9), normals: null, indices, count: n }; }
/** A view, and a record, of the first round that a later one reads. */
function rounds(): number {
  let first: Float32Array | null = null, early: Mesh | null = null, total = 0;
  for (let i = 0; i < 4; i++) {
    const m = box(8, true), points = m.positions; if (i === 0) { first = points.subarray(2, 5); early = m; }
    churn(); total += sum(first!) + (early!.normals ? sum(early!.normals) : 0) + sum(points) * i;
  }
  return total;
}
function shared2(): void { const p = measuredFirst(8), q = onlyNormals(8); churn(); show("returned", sum(p), sum(q), measure(oneOf(0)), measure(oneOf(1)), measure(oneOf(2)), measure(oneOf(3)), rounds()); }

// Tuples and lists.
function pair(n: number): [Float32Array, Float32Array] { return [ramp(n, 7), new Float32Array(n).fill(n)]; }
function halves(a: Float32Array): [Float32Array, Float32Array] { const left = a.slice(0, a.length / 2), right = a.slice(a.length / 2); churn(); return [left, right]; }
function layers(n: number): Float32Array[] { return [ramp(n, 1), ramp(n, 2), ramp(n * 2, 3)]; }
function lists(): void {
  const [a, b] = pair(16), [left, right] = halves(a), all = layers(8); let total = 0;
  churn();
  for (const layer of all) total += sum(layer);
  for (let i = 0; i < all.length; i++) total += all[i]![1]! * (i + 1);
  show("lists", sum(a), sum(b), sum(left), sum(right), total, all.length, sum(pair(4)[1]), sum(layers(4)[2]!));
}

// Kept: whole, one array of it, through a copy of the record, by a callee, in a closure, replaced in place.
const kept: Float32Array[] = [], records: Mesh[] = [];
class Holder { mesh: Mesh; constructor(mesh: Mesh) { this.mesh = mesh; } }
let holder: Holder | null = null;
function remember(m: Mesh): void { records.push(m); }
function keepOne(n: number): number { const m = box(n, true); kept.push(m.positions); return sum(m.indices); }
function keepCopy(n: number): number { const m = plane(n), copy = { ...m, count: 5 }; records.push(copy); return m.count; }
function replaced(n: number): number { const m = box(n, true); m.positions = ramp(n, 9); churn(); return measure(m); }
function captured(n: number): () => number { const m = box(n, false); return () => sum(m.positions); }
const shared = ramp(8, 8);
function withShared(own: boolean): Mesh { return { positions: shared, normals: own ? ramp(8, 1) : shared, indices: new Uint16Array(1), count: 0 }; }
function keeping(): void {
  const first = keepOne(16), second = keepCopy(16); remember(box(8, true)); holder = new Holder(plane(4)); const read = captured(8);
  churn();
  show("kept", first, second, kept.map(sum).join(","), records.map(measure).join(","), measure(holder.mesh), replaced(8), read());
  let total = 0; for (let i = 0; i < 4; i++) { const m = withShared(i % 2 === 0); total += measure(m); }
  show("shared", total, sum(shared));
}

/** In loops: declared in the body, replaced, left early, and the last one read after it. */
function loops(): void {
  let total = 0, last = plane(8);
  for (let i = 1; i < 9; i++) {
    const m = box(i, i % 2 === 0), p = m.positions; if (i === 5) continue; churn(); total += sum(p) + measure(m);
    if (i > 2) last = plane(i * 2);
    if (i === 7) break;
  }
  churn();
  show("loops", total, measure(last));
}
/** A field that throws after an array was made for the literal, caught here and by the caller. */
function count(n: number): number { if (n > 2) throw new Error(`count ${n}`); return n; }
function risky(n: number): Mesh { return { positions: ramp(8, n), normals: ramp(8, 1), indices: new Uint16Array(4), count: count(n) }; }
function throwing(): void {
  let text = "";
  for (let i = 0; i < 6; i++) { try { text += `${measure(risky(i))} `; const [a, b] = [ramp(8, 1), count(i)]; text += `${sum(a) + b} `; } catch (e) { text += `${(e as Error).message} `; } churn(); }
  show("throwing", text.trim());
}
meshes(); chained(8); chained(-1); shared2(); lists(); keeping(); loops(); throwing();

/** 768 KB each: 9,000 of them are 6.7 GB. */
function big(k: number): Mesh { const positions = new Float32Array(65536), normals = new Float32Array(65536); positions[k] = k; normals[k] = 1; return { positions, normals, indices: new Uint16Array(131072), count: k }; }
function many(): number {
  let total = 0;
  for (let i = 0; i < 3000; i++) { const m = big(i), { positions } = big(i + 1); total += m.positions[i]! + (m.normals ? m.normals[i]! : 0) + positions[i + 1]! + big(i + 2).positions[i + 2]!; }
  return total;
}
show("many", many());
