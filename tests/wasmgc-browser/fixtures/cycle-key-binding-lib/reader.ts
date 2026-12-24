import { peek, styleOf, take } from "./keys.ts";
export const reader = "reader";
export const early: string[] = [];
function tried(f: () => string): void {
  try { early.push(f()); } catch (e) { early.push(`${(e as Error).name}: ${(e as Error).message}`); }
}
tried(() => styleOf({ style: "blue", title: "t" }));
tried(() => take(["x", "y"]));
tried(() => peek(["x", "y"]));
