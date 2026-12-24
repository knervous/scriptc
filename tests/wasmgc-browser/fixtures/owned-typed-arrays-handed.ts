// Typed arrays a function returns, and arrays used through a view, a union or a condition, are freed by the function that holds
// them last (backend/wasmgc/owned-bytes.ts). After each case many arrays of the same sizes are made and filled, so storage freed
// too early is handed out again before it is read; the loops at the end run out of memory if the arrays are not freed at all.
let sunk = 0;
function sink(a: Float32Array): void { sunk += a[0]! === -777 ? 1 : 0; }
function churn(): void { for (let n = 0; n < 24; n++) for (const s of [2, 4, 8, 16, 32, 64, 256]) { const junk = new Float32Array(s); junk.fill(-777); sink(junk); } }
function sum(a: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * (i + 1); return s; }
const show = (name: string, ...values: (number | string | boolean)[]): void => { console.log(name, values.join(" ")); };
type View = Float32Array | Uint32Array | Uint8Array;

function ramp(n: number, k: number): Float32Array { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = i * k; return a; }
/** The bytes of any typed array, as calls into another module take them. */
function bytesOf(a: View | null): Uint8Array { return a ? new Uint8Array(a.buffer, a.byteOffset, a.byteLength) : NONE; }
const NONE = new Uint8Array(0);
function checksum(b: Uint8Array): number { let h = 0; for (let i = 0; i < b.length; i++) h = (h * 31 + b[i]!) | 0; return h; }

// Returned: a local, a new array, another function's result, one of two locals, from inside a loop, after a replacement.
function either(n: number, first: boolean): Float32Array { const a = ramp(n, 2), b = ramp(n, 3); churn(); if (first) return a; b[0] = 5; return b; }
function doubled(a: Float32Array): Float32Array { return a.map((x) => x * 2); }
function copied(a: Float32Array): Float32Array { return a.slice(1); }
function grown(n: number): Float32Array { let a: Float32Array = ramp(2, 1); while (a.length < n) { const b = new Float32Array(a.length * 2); b.set(a); a = b; } churn(); return a; }
function search(n: number): Float32Array { for (let i = 1; ; i++) { const a = ramp(i * 4, i); if (sum(a) > n) return a; } }
function chained(n: number): Float32Array { return either(n, n > 8); }
function nested(n: number, depth: number): Float32Array { if (depth === 0) return ramp(n, 7); const below = nested(n, depth - 1), mine = new Float32Array(n); for (let i = 0; i < n; i++) mine[i] = below[i]! + depth; return mine; }
function checked(n: number): Float32Array { const a = ramp(n, 1); if (n > 100) throw new RangeError("too long"); return a; }

/** Returned past a finally block: one that leaves the array alone, and one that reads and replaces it. */
let left = 0;
function past(n: number): Float32Array { const a = ramp(n, 9), b = ramp(n, 10); try { if (n > 4) return a; churn(); return b; } finally { left += b[1]!; } }
function replacing(n: number): Float32Array { let a = ramp(n, 9); try { return a; } finally { left += a[1]!; a = ramp(n, 1); churn(); left += a[1]!; } }

function returned(): void {
  const p = past(8), q = past(4), r = replacing(8);
  churn();
  show("past finally", sum(p), sum(q), sum(r), left);
  const a = either(16, true), b = either(16, false), c = grown(20), d = search(500), e = chained(8), f = nested(8, 5);
  churn();
  show("returned", sum(a), sum(b), sum(c), sum(d), sum(e), sum(f), sum(copied(a)), sum(doubled(b)));
  churn();
  show("after", sum(a), sum(b), sum(c), sum(d), sum(e), sum(f));
  for (const n of [4, 200]) { let text = ""; try { const g = checked(n); churn(); text = String(sum(g)); } catch (err) { text = (err as Error).message; } show("checked", n, text); }
}
/** The caller keeps some of the results: those are not freed. */
const kept: Float32Array[] = [];
class Holder { data: Float32Array; constructor(n: number) { this.data = ramp(n, 11); } }
const holders: Holder[] = [];
function keeping(): void {
  for (let i = 1; i < 5; i++) { kept.push(ramp(8, i)); holders.push(new Holder(i * 4)); const local = ramp(8, 100 + i); if (i === 3) kept.push(local); }
  churn();
  show("kept", kept.map(sum).join(","), holders.map((h) => sum(h.data)).join(","));
}

// Through a view, a union, a condition, a helper that hands the view on, two levels of them.
function send(b: Uint8Array): number { churn(); return checksum(b); }
function relay(a: View | null): number { return send(bytesOf(a)); }
function identity<T extends Float32Array>(a: T): T { return a; }
function views(which: number): void {
  const f = ramp(16, 1.5), u = new Uint32Array([1, 2, 3, which]);
  show("views", send(bytesOf(f)), send(bytesOf(u)), send(bytesOf(null)), relay(f), relay(u), relay(ramp(4, which)), send(bytesOf(which > 1 ? ramp(8, 2) : ramp(8, 3))));
  const v = bytesOf(f), w = identity(f), x: View = which > 1 ? f : u, y = f.subarray(4, 8), z = new DataView(f.buffer, 8);
  churn();
  show("held views", checksum(v), sum(w), x.length, checksum(bytesOf(x)), sum(y), z.getFloat32(0, true), z.byteLength);
}
/** A view that is returned keeps the array with it. */
function tail(n: number): Float32Array { const a = ramp(n, 4); return a.subarray(n - 4); }
function outliving(): void { const t = tail(16); churn(); show("outliving", sum(t), t.byteOffset); }
/** One of two kinds, neither of them null: the local is empty until it is given one, also where that never happens. */
function either2(n: number): Float32Array | string { const a = ramp(4, 8); if (n > 2) return a; return `none of ${n}`; }
function measured(v: Float32Array | string): number { return typeof v === "string" ? v.length : sum(v); }
function unions(n: number): number {
  if (n === 0) return -1;
  let total = 0;
  for (let i = 0; i < n; i++) { const v = either2(i); churn(); if (i === 3) return total + measured(v); total += measured(v) + measured(either2(i + 1)); }
  return total;
}
/** In a loop, views declared with the array go with it; one that is not, does not. */
function loops(): void {
  let total = 0, last: Uint8Array = NONE;
  for (let i = 1; i < 6; i++) { const a = ramp(8, i), v = bytesOf(a), head = a.subarray(0, 4); churn(); total += checksum(v) + sum(head); if (i === 2) last = v; }
  churn();
  show("loops", total, checksum(last));
  let a: Float32Array = ramp(4, 1), before = a; for (let i = 0; i < 3; i++) { before = a; a = ramp(4, i + 5); churn(); total += sum(before); }
  show("before", total, sum(before), sum(a));
}
/** Written inside an expression. */
function inside(n: number): number {
  let a: Float32Array = new Float32Array(4), total = 0;
  for (let i = 0; i < n; i++) { const b = ramp(4, i); if ((a = b)[1]! > 1) total += a[3]!; churn(); total += a[2]!; }
  return total;
}
/** A temporary under a condition, dropped, compared, measured, in a call that throws. */
function fails(b: Uint8Array): number { if (b.length > 8) throw new Error(`length ${b.length}`); return b.length; }
function temporaries(n: number): void {
  let caught = 0;
  for (let i = 0; i < 6; i++) { try { caught += fails(bytesOf(ramp(i, 1))); } catch { caught += 100; } churn(); }
  const base = ramp(4, 1);
  show("temporaries", caught, sum(n > 2 ? ramp(4, n) : base), ramp(n, 1).length, ramp(n, 1) === base, base.slice(1, 3).length, sum(base.slice(2)), (n > 100 && sum(ramp(8, 1))) || "none", new TextDecoder().decode(new Uint8Array([104, 105, 32 + n]).slice(0, 2)));
  ramp(4, 1);
}
returned(); keeping(); views(1); views(2); outliving(); loops(); show("inside", inside(5)); show("unions", unions(0), unions(2), unions(9)); temporaries(3);

/** 256 KB each: 25,000 of them are 6 GB. */
const BIG = 65536;
function big(k: number): Float32Array { const a = new Float32Array(BIG); a[k % BIG] = k; return a; }
let total = 0;
function many(): void {
  let last: Float32Array = big(0);
  for (let i = 1; i < 5000; i++) {
    const a = big(i);
    total += a[i]! + bytesOf(big(i)).length + send1(bytesOf(a));
    if (i % 7 === 0) continue;
    total += (i % 2 ? big(i) : a)[i]! + a.slice(i, i + 2)[0]!;
    last = big(i + 1);
    if (last[i + 1]! !== i + 1) total = NaN;
  }
}
function send1(b: Uint8Array): number { return b[0]!; }
many();
show("many", total);
