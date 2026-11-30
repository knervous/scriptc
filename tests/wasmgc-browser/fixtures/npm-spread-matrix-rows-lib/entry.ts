import { pack } from "spreadrows";
export function run(): void {
  const m = { a: 2, b: 0, c: 0, d: 4, e: 10, f: 20 };
  console.log(pack(m, true));
  console.log(pack(m, false));
  console.log(pack({ a: 1, b: 0.5, c: 0.25, d: 1, e: 3, f: -2 }, false));
}
