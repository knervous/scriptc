// @native-only: a typed array's buffer as a value of its own is refused on the engine lane (it has no page form there)
// The buffer of a typed array keeps the array's storage: an array whose `.buffer` is taken as a value is not freed with the
// function that made it (backend/wasmgc/owned-bytes.ts). A buffer that only goes on into a view of it is.
function churn(): void { for (let i = 0; i < 200; i++) { const junk = new Float32Array(8); junk.fill(-7); if (junk[1]! !== -7) console.log("?"); } }
function ramp(n: number, k: number): Float32Array { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = i * k; return a; }
function sum(a: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * (i + 1); return s; }
function bufferOf(n: number): ArrayBufferLike { const a = ramp(n, 6); return a.buffer; }
function kept(n: number): { buffer: ArrayBufferLike; n: number } { const a = ramp(n, 2); return { buffer: a.buffer, n }; }
function second(n: number): number { const a = ramp(n, 3), b = new Float32Array(a.buffer, 8, 2), bytes = new Uint8Array(a.buffer); churn(); return sum(b) + bytes.length + sum(a); }
const b = new Float32Array(bufferOf(8)), k = kept(8); churn();
console.log(sum(b), sum(new Float32Array(k.buffer)), k.n, second(8), new Uint8Array(ramp(8, 1).buffer).length);
