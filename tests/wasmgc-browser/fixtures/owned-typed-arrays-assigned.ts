// Typed arrays a local is given inside an expression: the array it held before goes, and nothing else does.
// (More memory than there is, if the replaced arrays stayed.)
function replaced(n: number): number { let a = new Float32Array(4), sum = 0; for (let i = 0; i < n; i++) sum += (a = new Float32Array(1 << 16)).length; return sum + a.length; }
console.log(replaced(9000));
function both(n: number): number { let a = new Float64Array(1), sum = 0; for (let i = 0; i < n; i++) { a = new Float64Array(1 << 15); a[1] = i; sum += (a = new Float64Array(1 << 15)).length + 1; sum += a[1]!; } return sum; }
console.log(both(5000));
function next(i: number, end: number): Uint8Array { const x = new Uint8Array(i < end ? 1 << 18 : 0); if (x.length) x[5] = i; return x; }
function until(end: number): number { let part: Uint8Array, i = 0, sum = 0; while ((part = next(i++, end)).length > 0) sum += part[5]!; return sum + part.length; }
console.log(until(8000));
function maybe(n: number): string { let a: Int32Array | null = null, made = 0; for (let i = 0; i < n; i++) if (i % 3 && (a = new Int32Array(1 << 16)).length) { made++; a[0] = i; } return `${made} ${a ? a[0] : "none"}`; }
console.log(maybe(9000), maybe(1));

// The old array is still in use where it is read before the assignment, kept, handed back, or seen through a view.
const other: Float32Array[] = []; const spend = (): number => { let s = 0; for (let i = 0; i < 24; i++) { const x = new Float32Array(16).fill(7 + i); s += x[3]!; if (i % 5 === 0) other.push(x); } return s; };
function add(a: Float32Array, b: Float32Array): string { spend(); return `${a[0]},${b[0]}`; }
function operand(): string { let a = new Float32Array(16).fill(1), out = ""; for (let i = 0; i < 4; i++) out += add(a, (a = new Float32Array(16).fill(i + 2))) + " "; return out + a[0]; }
function order(): string { let a = new Float32Array(16).fill(1); const first = [a, (a = new Float32Array(16).fill(2)), a]; spend(); return first.map((x) => x[1]).join(); }
function grown(): string { let a = new Float32Array(2).fill(3); for (let i = 0; i < 5; i++) { const n = (a = more(a)).length; spend(); if (n > 30) break; } return a.join(); }
function more(a: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> { const b = new Float32Array(a.length * 2); b.set(a); b[a.length] = a.length; return b; }
function viewed(): string { let a = new Float32Array(16).fill(1); const v = a.subarray(2, 4); const n = (a = new Float32Array(16).fill(5)).length; spend(); return `${v[0]} ${a[0]} ${n}`; }
function named(): string { let a = new Float32Array(16).fill(1), out = ""; for (let i = 0; i < 3; i++) { const b = (a = new Float32Array(16).fill(i)); spend(); out += `${b[1]}${a[1]} `; } return out; }
function chained(): string { let a: Float32Array, b: Float32Array, out = ""; for (let i = 0; i < 3; i++) { a = b = new Float32Array(16).fill(i + 4); spend(); out += `${a[1]}${b[2]} `; b = new Float32Array(16).fill(9); spend(); out += `${a[3]} `; } return out; }
function given(end: number): Float32Array { let a = new Float32Array(16); for (let i = 0; i < end; i++) if ((a = new Float32Array(16).fill(i + 1))[0] === 2) return a; spend(); return a[0] ? (a = new Float32Array(16).fill(8)) : a; }
function giving(n: number): Float32Array { let a: Float32Array; if ((a = new Float32Array(16).fill(n)).length > 20) return new Float32Array(1); spend(); return a; }
const store: { at: Float32Array } = { at: new Float32Array(1) };
function stored(): string { let a = new Float32Array(16).fill(1); for (let i = 0; i < 3; i++) { store.at = (a = new Float32Array(16).fill(i + 10)); spend(); } a = new Float32Array(16); spend(); return `${store.at[4]}${a[0]}`; }
function twice(): string { let a = new Float32Array(16).fill(1); const s = `${(a = new Float32Array(16).fill(2))[0]}${(a = new Float32Array(16).fill(3))[0]}${a[0]}`; spend(); return s + a[5]; }
function thrown(): string { let a = new Float32Array(16).fill(1); try { for (let i = 0; i < 5; i++) if ((a = new Float32Array(16).fill(i))[0] === 3) throw new Error("three"); } catch (e) { spend(); return `${(e as Error).message} ${a[7]}`; } return "none"; }
function argument(a: Float32Array): string { const was = a; let s = ""; for (let i = 0; i < 2; i++) s += (a = new Float32Array(16).fill(i + 20))[0]; spend(); return `${s} ${was[0]} ${a[0]}`; }
const mine = new Float32Array(16).fill(6);
for (let r = 0; r < 3; r++) console.log(operand(), "|", order(), "|", grown(), "|", viewed(), "|", named(), "|", chained(), "|", given(r)[2], given(3)[2], giving(r)[9], "|", stored(), "|", twice(), "|", thrown(), "|", argument(mine), mine[0]);
console.log(other.length, other.every((x) => x[0] === x[15]));
