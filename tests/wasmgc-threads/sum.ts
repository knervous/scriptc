// A threads=shared fixture with scalar calls only: worker k of n sums f(i) over the i with i % n == k, and the owner
// prints the total. Any split gives the same total.
const N = 300000;

function f(i: number): number {
  return ((i * 7919) % 1009) + (i % 13);
}

export function part(worker: number, workers: number): number {
  let s = 0;
  for (let i = worker; i < N; i += workers) s += f(i);
  return s;
}

export function report(total: number): void {
  console.log("sum of f over", N, "values:", total);
}

export function twice(v: number): number {
  if (v < 0) throw new RangeError(`negative input ${v}`);
  return v * 2;
}
