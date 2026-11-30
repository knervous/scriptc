import { run as go } from "inferfield";
export function run(): void {
  go([undefined, null, 7, { k: 1 }]);
}
