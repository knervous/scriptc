import { pong, pongReady, early } from "./pong.ts";
export const label: string = "ping";
export let hits = 0;
export function ping(n: number): string {
  hits++;
  return n <= 0 ? "." : "i" + pong(n - 1);
}
export function bump(): void {
  hits += 10;
}
console.log("ping body", label, pongReady, early, ping(1), hits);
