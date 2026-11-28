import { Derived } from "./derived.ts";
export class Base {
  kind(): string {
    return "base";
  }
}
console.log("base body", new Derived().kind());
