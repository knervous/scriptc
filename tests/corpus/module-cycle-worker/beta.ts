import { alphaValue, readBeta } from "./alpha.ts";
export const betaValue: number = 2;
function readAlpha(): string {
  try {
    return `alpha=${alphaValue}`;
  } catch (e) {
    return (e as Error).message;
  }
}
console.log("beta body", readAlpha(), readBeta());
