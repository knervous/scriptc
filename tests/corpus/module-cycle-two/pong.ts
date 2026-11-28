import { ping, label, hits, bump } from "./ping.ts";
export function pong(n: number): string {
  return n <= 0 ? "!" : "o" + ping(n - 1);
}
function attempt(what: string, read: () => unknown): string {
  try {
    return `${what}=${String(read())}`;
  } catch (e) {
    return `${what}: ${(e as Error).name}: ${(e as Error).message} ${e instanceof ReferenceError}`;
  }
}
console.log(attempt("label", () => label));
console.log(attempt("hits", () => hits));
console.log(attempt("ping", () => ping(0)));
console.log(attempt("bump", () => { bump(); return "done"; }));
export const pongReady = true;
export const early = typeof ping;
