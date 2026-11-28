import { Level, ceiling, weight } from "./levels.ts";
import { early } from "./probe.ts";
const floor = Level.Low;
export function describe(): string {
  return `${floor}-${weight(Level.Mid)}-${ceiling}`;
}
console.log("rules body", floor, Level.High, early, describe());
