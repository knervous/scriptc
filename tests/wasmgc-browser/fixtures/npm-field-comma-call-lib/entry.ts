import { Counter } from "commafield";
export function run(): void {
  const c = new Counter();
  console.log(c.base, c.before, c.count, new Counter(2).count);
}
