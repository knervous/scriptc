import { build } from "optself";
export function run(): void {
  console.log(build({}));
  console.log(build({ _dlr: { c: (f: unknown) => { console.log("c", typeof f); } } }));
}
