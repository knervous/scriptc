// Typed arrays one call holds alone are freed when it is done with them (backend/wasmgc/owned-bytes.ts). After each case many
// arrays of the same sizes are made and filled, so storage freed too early is handed out again before it is read.

const kept: Float32Array[] = [];
let held: Float32Array | null = null;
class Box { data: Float32Array; constructor(data: Float32Array) { this.data = data; } }
const boxes: Box[] = [];

function churn(): void {
  for (let n = 0; n < 64; n++) {
    const sizes = [8, 16, 32, 64, 100, 128, 256];
    for (const s of sizes) {
      const junk = new Float32Array(s);
      junk.fill(-777);
      sink(junk);
    }
  }
}
let sunk = 0;
function sink(a: Float32Array): void { sunk += a[0]! === -777 ? 1 : 0; }
function sum(a: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * (i + 1); return s; }
function ramp(n: number, k: number): Float32Array { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = i * k; return a; }
function keep(a: Float32Array): void { kept.push(a); }
function hold(a: Float32Array): void { held = a; }
function same(a: Float32Array): Float32Array { return a; }
function wrap(n: number): Float32Array { return ramp(n, 3); }
function grow(a: Float32Array): Float32Array { const b = new Float32Array(a.length * 2); b.set(a); return b; }
function fail(a: Float32Array, when: boolean): number { if (when) throw new Error("x"); return a[0]!; }

/** A local freed at the return; the result is computed from it first. */
function localAtReturn(): number { const a = ramp(32, 2); const s = sum(a); churn(); return s + sum(a); }
/** A callee keeps it: never freed. */
function keptByCallee(): number { const a = ramp(16, 5); keep(a); churn(); return sum(kept[kept.length - 1]!); }
/** A callee holds it in a module variable. */
function heldByCallee(): number { const a = ramp(16, 7); hold(a); churn(); return sum(held!); }
/** A callee hands it back, and the caller keeps what it got. */
function aliasedByCallee(): number { const a = ramp(8, 11); const b = same(a); kept.push(b); churn(); return sum(kept[kept.length - 1]!); }
/** A closure captures it. */
function captured(): number { const a = ramp(8, 13); const f = () => sum(a); churn(); return f(); }
/** Stored in an object. */
function storedInObject(): number { const a = ramp(32, 17); boxes.push(new Box(a)); churn(); return sum(boxes[boxes.length - 1]!.data); }
/** Stored in an array literal that is kept. */
function storedInArray(): number { const a = ramp(16, 19); const list = [a]; kept.push(list[0]!); churn(); return sum(kept[kept.length - 1]!); }
/** A view in a local outlives the array's re-declaration in a loop. */
function viewAcrossLoop(): number {
  let view: Float32Array | null = null, s = 0;
  for (let i = 0; i < 4; i++) {
    const a = ramp(64, i + 1);
    if (i === 0) view = a.subarray(0, 8);
    churn();
    s += sum(view!);
  }
  return s;
}
/** A view passed straight to a borrowing callee. */
function viewBorrowed(): number { const a = ramp(64, 3); const s = sum(a.subarray(8, 24)); churn(); return s + sum(a); }
/** `raw[end++] += x` holds the array in a compiler temporary. */
function compoundElement(): number { const raw = new Float32Array(32); let end = 0; for (let j = 0; j < 40; j++) { end = end % 32; raw[end++] += j; } churn(); return sum(raw); }
/** Temporaries: copied from, and borrowed by a call. */
function temporaries(): number {
  const dst = new Float32Array(32);
  dst.set(new Float32Array([1, 2, 3, 4]));
  const s = sum(ramp(32, 9)) + sum(new Float32Array(16).fill(2));
  churn();
  return s + sum(dst);
}
/** Thrown past, caught, and read after. */
function thrownPast(): number {
  const a = ramp(16, 23);
  let s = 0;
  try { s += fail(a, true); } catch { s += 1000; }
  churn();
  return s + sum(a);
}
/** A chain of fresh results. */
function freshChain(): number { const a = wrap(32); churn(); return sum(a); }
/** Reassigned from a function of itself: the new value reads the old one before it is freed. */
function reassigned(): number { let a = ramp(8, 1); for (let i = 0; i < 4; i++) { a = grow(a); churn(); } return sum(a) + a.length; }
/** Re-declared in a loop, only borrowed. */
function redeclared(): number { let s = 0; for (let i = 0; i < 50; i++) { const a = ramp(100, i); s += sum(a); } churn(); return s; }
/** Returned from inside a loop and try/finally. */
function earlyReturn(): number { const r = pick(5); churn(); return sum(r); }
function pick(n: number): Float32Array {
  for (let i = 0; i < 10; i++) {
    const a = ramp(16, i);
    try { if (i === n) return a; } finally { sunk++; }
  }
  return new Float32Array(1);
}
/** One of two locals returned. */
function eitherReturned(): number { const a = choose(true), b = choose(false); churn(); return sum(a) * 2 + sum(b); }
function choose(first: boolean): Float32Array { const x = ramp(8, 2), y = ramp(8, 3); return first ? x : y; }
/** Recursion passing arrays down. */
function recursion(): number { const a = ramp(16, 1); const s = deep(a, 6); churn(); return s + sum(a); }
function deep(a: Float32Array, n: number): number { if (n === 0) return sum(a); const b = new Float32Array(a.length); b.set(a); b[0] = n; return deep(b, n - 1) + b[0]!; }
/** A typed array made from another (a copy) and the source kept. */
function copyKeepsSource(): number { const a = ramp(16, 29); const b = new Float32Array(a); keep(a); b[0] = 99; churn(); return sum(kept[kept.length - 1]!) + sum(b); }
/** The same array passed twice, once to a keeper. */
function passedTwice(): number { const a = ramp(8, 31); both(a, a); churn(); return sum(kept[kept.length - 1]!); }
function both(x: Float32Array, y: Float32Array): void { sink(x); keep(y); }
/** Many renders in a row: memory must not run out when arrays are freed. */
function manyRenders(): number { let s = 0; for (let i = 0; i < 3000; i++) { const a = new Float32Array(20000); a[i % 20000] = 1; s += a[i % 20000]!; } return s; }
/** All of the above's side effects, read at the end. */
function totals(): number { churn(); let s = sunk; for (const k of kept) s += sum(k); for (const b of boxes) s += sum(b.data); return s; }
// The series' own passes copy loops (a fast and a general version), move the general one out of line, and cache addresses.
const src = new Float32Array(256); for (let i = 0; i < 256; i++) src[i] = (i * 37) % 101;
function dot(a: Float32Array, b: Float32Array, n: number): number { let s = 0; for (let i = 0; i < n; i++) s += a[i]! * b[i]!; return s; }
/** Made in a loop that is versioned on its bounds, one kept now and then. */
function versionedKeep(): number { let s = 0; const n = src.length; for (let i = 0; i < n; i++) { const t = new Float32Array(16); for (let j = 0; j < 16; j++) t[j] = src[(i + j) & 255]! * i; if (i % 50 === 7) keep(t); s += dot(t, src, 16); } churn(); for (let k = kept.length - 5; k < kept.length; k++) s += sum(kept[k]!); return s; }
/** Swapped between two locals over a loop. */
function swapped(): number { let a = new Float32Array(32), b = new Float32Array(32); a.set(src.subarray(0, 32)); for (let r = 0; r < 9; r++) { for (let i = 0; i < 32; i++) b[i] = a[(i + 1) & 31]! + r; const t = a; a = b; b = t; } churn(); return sum(a) + sum(b); }
/** Replaced inside a loop while an outer one reads it. */
function replaced(): number { let a = new Float32Array(8), s = 0; for (let r = 0; r < 200; r++) { for (let i = 0; i < a.length; i++) a[i] = src[i]! + r; s += sum(a); a = new Float32Array(8 + (r & 7)); } churn(); return s + sum(a); }
/** Out of a loop by break, continue and return, with one array held each time. */
function jumps(): number { let s = 0; outer: for (let r = 0; r < 40; r++) { const a = new Int32Array(16); for (let i = 0; i < 16; i++) { a[i] = i * r; if (i === 11 && r % 3 === 0) continue outer; if (r === 33) break outer; } s += a[15]!; } churn(); return s; }
function early(k: number): number { for (let r = 0; r < 10; r++) { const a = new Int32Array(16); a.fill(r); if (r === k) return a[3]! + a[15]!; } return -1; }
function earlyReturns(): number { let s = 0; for (let k = 0; k < 12; k++) s = s * 3 + early(k); churn(); return s; }
/** A throw in the middle of a versioned loop, caught by the caller and by itself. */
function partly(n: number, at: number): number { const a = new Float64Array(n); let s = 0; for (let i = 0; i < n; i++) { a[i] = src[i & 255]! * 2; if (i === at) throw new RangeError("at " + i); s += a[i]!; } return s; }
function thrownInLoop(): number { let s = 0; for (let r = 0; r < 300; r++) { try { s += partly(64, r % 80); } catch (e) { s += (e as Error).message.length; } } churn(); return s; }
function thrownCaughtHere(): number { let s = 0; for (let r = 0; r < 300; r++) { const a = new Float32Array(24); try { a.fill(r); if (r % 3 === 1) throw new Error("no"); s += a[23]!; } catch { s += sum(a); } } churn(); return s; }
/** A temporary in a versioned loop, a view of one, and one made only on one side of a condition. */
function temporariesInLoops(): number { const out = new Float32Array(64); let s = 0; for (let r = 0; r < 100; r++) { out.set(new Float32Array(src.subarray(r, r + 64))); out.set(new Float32Array(32).fill(r).subarray(0, 8), 8); s += (r & 1 ? sum(new Float32Array(src)) : 0) + sum(out); } churn(); return s; }
/** Every element kind, freed and made again: a new array always reads zero. */
function zeroed(): number { let bad = 0; for (let r = 0; r < 200; r++) { const a = new Uint8Array(40), b = new Int16Array(40), c = new Float64Array(40), d = new Uint32Array(40); for (let i = 0; i < 40; i++) { if (a[i] !== 0 || b[i] !== 0 || c[i] !== 0 || d[i] !== 0) bad++; a[i] = 255; b[i] = -1; c[i] = NaN; d[i] = 0xffffffff; } } return bad; }
/** 300,000 arrays of 4 KB one after another: they do not fit unless each goes back. */
function many(): number { let s = 0; for (let i = 0; i < 300000; i++) { const a = new Float32Array(1024); a[i & 1023] = 1; s += a[i & 1023]!; } return s; }
class Mover { private scratch = new Float32Array(16); step(k: number): number { const m = new Float32Array(16); for (let i = 0; i < 16; i++) m[i] = this.scratch[i]! + k; this.scratch.set(m); return m[k & 15]!; } take(): Float32Array { const m = new Float32Array(16); m.set(this.scratch); this.scratch = m; return m; } }
/** Methods: one frees, one stores what it made. */
function methods(): number { const v = new Mover(); let s = 0; for (let i = 0; i < 90; i++) { s += v.step(i); if (i % 9 === 0) s += v.take()[2]!; } churn(); return s + v.step(1) + sum(v.take()); }
function* chunks(n: number): Generator<Float32Array> { for (let i = 0; i < n; i++) { const a = new Float32Array(8); a.fill(i); yield a; } }
/** A generator's arrays outlive its steps. */
function generated(): number { const all: Float32Array[] = []; for (const c of chunks(20)) all.push(c); churn(); return all.reduce((t, a) => t + sum(a), 0); }
function viewed(): number { const a = new Uint8Array(32); const v = new DataView(a.buffer); v.setFloat32(4, 1.5); churn(); return a[4]! * 256 + a[5]!; }

function show(name: string, run: () => number): void { let text = ""; try { text = String(run()); } catch (e) { text = "threw " + (e as Error).message; } console.log(name, text); }
show("localAtReturn", localAtReturn);
show("keptByCallee", keptByCallee);
show("heldByCallee", heldByCallee);
show("aliasedByCallee", aliasedByCallee);
show("captured", captured);
show("storedInObject", storedInObject);
show("storedInArray", storedInArray);
show("viewAcrossLoop", viewAcrossLoop);
show("viewBorrowed", viewBorrowed);
show("compoundElement", compoundElement);
show("temporaries", temporaries);
show("thrownPast", thrownPast);
show("freshChain", freshChain);
show("reassigned", reassigned);
show("redeclared", redeclared);
show("earlyReturn", earlyReturn);
show("eitherReturned", eitherReturned);
show("recursion", recursion);
show("copyKeepsSource", copyKeepsSource);
show("passedTwice", passedTwice);
show("manyRenders", manyRenders);
show("totals", totals);
show("versionedKeep", versionedKeep);
show("swapped", swapped);
show("replaced", replaced);
show("jumps", jumps);
show("earlyReturns", earlyReturns);
show("thrownInLoop", thrownInLoop);
show("thrownCaughtHere", thrownCaughtHere);
show("temporariesInLoops", temporariesInLoops);
show("zeroed", zeroed);
show("many", many);
show("methods", methods);
show("generated", generated);
show("viewed", viewed);
