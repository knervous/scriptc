import { pack } from "incnarrow";
export function run(): void {
  console.log(pack(new Uint8Array([1, 2, 0, 0, 3, 4, 0, 0, 5, 6, 0, 0]), 3, 2, 4));
}
