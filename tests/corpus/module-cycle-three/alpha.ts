import { beta, betaCount } from "./beta.ts";
export const alphaName = "alpha";
export function alpha(): string {
  return `${alphaName}>${beta()}`;
}
console.log("alpha body", betaCount, alpha());
