import { Base } from "./base.ts";
try {
  console.log("derived reads", typeof Base);
} catch (e) {
  console.log("derived reads", (e as Error).name, (e as Error).message);
}
export class Derived extends Base {
  kind(): string {
    return "derived";
  }
}
console.log("derived body done");
