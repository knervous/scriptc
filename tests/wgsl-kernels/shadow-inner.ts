// Inner loops kernel discovery cannot bound by their literal range (experimentalKernelDiscovery "shadow" and "lower"):
// an inner bound of 2.5 (k reaches 2), an inner start of 0.5 (every index a non-index, so the reads are undefined), and
// an inner induction its body writes (k skips). Each loop is refused, so the program's results are the CPU's and no
// shadow run has anything to compare; one well-formed inner loop beside them keeps its shadow kernel. The program
// prints the CPU's results.
function halfBound(out: Float32Array, src: Float32Array, n: number): void {
  for (let i = 0; i < n; i++) for (let k = 0; k < 2.5; k++) out[i * 3 + k] = src[i * 3 + k]! + 1;
}
function halfStart(out: Float32Array, src: Float32Array, n: number): void {
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0.5; k < 3; k++) s += src[i * 3 + k]!; out[i] = s; }
}
function skipping(out: Float32Array, src: Float32Array, n: number): void {
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { out[i * 3 + k] = src[i * 3 + k]! * 2; k = k + 1; }
}
function rows(out: Float32Array, src: Float32Array, n: number): void {
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = src[i * 3 + k]! - 1;
}

const N = 4000;
const src = new Float32Array(N * 3 + 1);
for (let i = 0; i < src.length; i++) src[i] = Math.fround((i % 97) * 0.25 - 7);
const hash = (a: Float32Array): string => {
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < a.length; i++) { const x = a[i]!; h = Math.imul(h ^ (x !== x ? 0x7fc00000 : Math.round(x * 64) | 0), 16777619); }
  return (h >>> 0).toString(16);
};
for (const [name, f, len] of [["halfBound", halfBound, N * 3 + 1], ["halfStart", halfStart, N], ["skipping", skipping, N * 3 + 1], ["rows", rows, N * 3]] as const) {
  const out = new Float32Array(len);
  for (let r = 0; r < 3; r++) f(out, src, N);
  console.log(`${name} ${hash(out)} ${out[0]} ${out[1]} ${out[2]} ${out[len - 1]}`);
}
