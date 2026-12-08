// Imported only as a type: never runs.
import { Registry } from "./registry.ts";
console.log("model ran");
export class Model {
  registry: Registry = new Registry();
  title(): string { return this.registry.titles.join(); }
}
