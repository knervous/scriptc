import { Shape as Figure, makeShape } from "./shapes.ts";
function attempt(what: string, run: () => unknown): string {
  try {
    return `${what} ok ${String(run())}`;
  } catch (e) {
    return `${what} ${(e as Error).name}: ${(e as Error).message}`;
  }
}
export function probe(): string {
  return [
    attempt("new", () => new Figure("p").name),
    attempt("static", () => Figure.made),
    attempt("method", () => makeShape().name),
    attempt("instanceof", () => ({}) instanceof Figure),
    attempt("value", () => typeof Figure),
  ].join("; ");
}
console.log("probe body", probe());
