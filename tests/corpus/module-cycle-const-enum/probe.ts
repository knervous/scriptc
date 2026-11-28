import { describe } from "./rules.ts";
import { Level, weight } from "./levels.ts";
export const early = weight(Level.Low);
try {
  console.log("probe", describe());
} catch (e) {
  console.log("probe", (e as Error).name, (e as Error).message);
}
