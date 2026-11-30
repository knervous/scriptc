import { first } from "raceu";
export function run(): void {
  void first(Promise.resolve(42));
}
