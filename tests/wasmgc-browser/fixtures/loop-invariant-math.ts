// Math calls a loop computes from values it never writes run once before the loop (ir/loop-invariant-math-wasmgc.ts):
// the loop sees the same doubles. A captured binding the loop can change through a call keeps its call per iteration,
// as does Math.random; a loop that runs no iteration, and a call in a branch never taken, change nothing.
// @options: {"fastMath": false}
function makeField() {
  let t = 0.25, k = 3;
  const out = new Float64Array(64);
  const wave = (rows: number, cols: number): number => {
    let sum = 0;
    for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) {
      const v = Math.sin(z * 0.3 - t * 0.7) * Math.cos(x * 0.2 + t) + Math.sqrt(t + k) * Math.atan2(k, z + 1);
      out[(z * cols + x) % 64] = v;
      sum += v;
    }
    return sum;
  };
  const bump = (): number => { t += 0.5; return t; };
  const withCall = (n: number): number => {
    let sum = 0;
    // `t` changes through bump() inside the loop: Math.sin(t) is computed on every iteration.
    for (let i = 0; i < n; i++) { sum += Math.sin(t) + (i === 2 ? bump() : 0); }
    return sum;
  };
  return { wave, withCall, out, step: (dt: number) => { t += dt; k = k * 1.5; } };
}
const f = makeField();
console.log(f.wave(6, 5).toFixed(12), f.out[7]!.toFixed(12));
f.step(1.75);
console.log(f.wave(3, 9).toFixed(12), f.wave(0, 4), f.wave(4, 0));
console.log(f.withCall(5).toFixed(12));

// Math.random stays in the loop: every iteration draws.
const seen = new Set<number>();
for (let i = 0; i < 20; i++) seen.add(Math.random() * Math.sqrt(2));
console.log(`random draws ${seen.size}`);

// A parameter limit and an invariant call only a rare branch reads.
function branchy(n: number, a: number): number {
  let s = 0;
  for (let i = 0; i < n; i++) s += i % 7 === 6 ? Math.exp(a) * Math.log(a + 1) : i;
  return s;
}
console.log(branchy(20, 1.5).toFixed(12), branchy(0, 2), branchy(3, -0.5));
