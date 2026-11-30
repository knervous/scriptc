import { run as go } from "racemix";
export function run(): void {
  void go(Promise.resolve("step"));
}
