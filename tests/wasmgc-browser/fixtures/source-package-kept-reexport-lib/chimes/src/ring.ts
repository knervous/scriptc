// Loaded only through its kept re-export; its top level reads bindings of the modules it imports.
import { strike } from "./bell.ts";
import { label } from "./label.ts";
const first = strike(label(3));
console.log("ring ready:", first);
export function ring(): string {
  return first;
}
