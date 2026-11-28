import { report } from "./report.ts";
export function format(n: number): string {
  return `#${n}`;
}
export function decorate(n: number): string {
  return prefix + format(n);
}
const prefix = "~";
console.log("format body", report);
