import { run as go } from "errpage";
export function run(): void {
  void go(globalThis);
}
