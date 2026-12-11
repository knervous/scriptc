// A typed record with an index signature, handed to JavaScript: its keys held by index are its own keys there too
// (hasOwnProperty, `in`, Object.keys, descriptors, reads, JSON), declared fields first, then the others in JS own-key
// order; and Object.prototype.hasOwnProperty.call answers them in TypeScript (backend/wasmgc/emitter.ts
// recordAccessorsBuild: engine dyn's open-record Keys and Read).
import { probe } from "./js-record-open-keys-page-helper.js";
const items: Record<string, number> = {};
items["k3"] = 3;
items["7"] = 70;
const fixed: { a: number; b?: string } & Record<string, number | string | undefined> = { a: 1 };
fixed["k3"] = 4;
console.log(probe(items));
console.log(probe(fixed));
console.log(Object.prototype.hasOwnProperty.call(items, "k3"), Object.prototype.hasOwnProperty.call(fixed, "k3"), Object.prototype.hasOwnProperty.call(fixed, "b"), "k3" in items);
