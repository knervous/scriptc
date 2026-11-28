import { describe } from "./rules.ts";
export const enum Level {
  Low = 1,
  Mid = 5,
  High = 9,
}
export let ceiling = Level.High * 2;
export function weight(level: Level): number {
  return level * 10;
}
console.log("levels body", Level.Mid, typeof describe);
