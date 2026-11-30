import { before, own } from "earlyhasown";
export function run(): void {
  console.log(before, own("view"), own("phase"), own("toString"));
}
