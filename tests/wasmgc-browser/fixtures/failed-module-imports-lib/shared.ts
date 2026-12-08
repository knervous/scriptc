import { count } from "./count.ts";
count.shared++;
const wanted: number[] = JSON.parse("[1]");
if (wanted.length < 2) throw new Error("the list is too short");
const seen = new Map<string, number>();
export const title = "shared";
export function note(name: string): number {
  seen.set(name, (seen.get(name) ?? 0) + 1);
  return seen.size;
}
