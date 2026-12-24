// A threads=shared module: worker k of n sums the numbers below N that leave k over n.
const N = 1000;

export function part(worker: number, workers: number): number {
  let s = 0;
  for (let i = worker; i < N; i += workers) s += i;
  return s;
}
