import { betaValue } from "./beta.ts";
export const alphaValue: number = 1;
export function readBeta(): string {
  try {
    return `beta=${betaValue}`;
  } catch (e) {
    return (e as Error).message;
  }
}
console.log("alpha body", readBeta());
