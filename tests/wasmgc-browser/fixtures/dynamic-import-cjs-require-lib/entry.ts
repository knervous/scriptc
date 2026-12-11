import pkg from "cjsentry";
export function mode(): string {
  return pkg.mode;
}
export function twice(n: number): number {
  return pkg.twice(n);
}
export function loads(): number {
  return pkg.loads();
}
