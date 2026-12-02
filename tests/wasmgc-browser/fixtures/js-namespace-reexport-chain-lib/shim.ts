export * from "./real/index.ts";
import { mountApp as mountReal } from "./real/index.ts";
export function mountApp(name: string): string { return mountReal(name) + " (timed)"; }
