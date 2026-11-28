import { gamma, gammaList } from "./gamma.ts";
import { alphaName } from "./alpha.ts";
export let betaCount = gammaList.length;
export function beta(): string {
  return `beta>${gamma()}`;
}
try {
  console.log("beta reads", alphaName);
} catch (e) {
  console.log("beta:", (e as Error).message);
}
betaCount += 1;
console.log("beta body", betaCount, beta());
