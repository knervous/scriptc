import { alpha } from "./alpha.ts";
import { betaCount } from "./beta.ts";
export const gammaList: number[] = [1, 2, 3];
export function gamma(): string {
  return "gamma";
}
export function gammaTotal(): number {
  return gammaList.reduce((a, b) => a + b, 0) + betaCount;
}
for (const probe of [() => alpha(), () => betaCount]) {
  try {
    console.log("gamma probe", probe());
  } catch (e) {
    console.log("gamma probe", (e as Error).name, (e as Error).message);
  }
}
