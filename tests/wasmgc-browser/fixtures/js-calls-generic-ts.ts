// @native-only: the engine model refuses Object.freeze of a possibly-aliased value inside defineEffect
// A generic TypeScript function whose type parameter keys a Record (a UI renderer's defineEffect<P extends string>, whose
// ApplicationEffect<P> holds `parameters: Readonly<Record<P, ParameterRange>>`), imported through re-exports (export *
// of export {…} from) and called from JavaScript and from TypeScript: the parameters keep the order the caller wrote
// (they set the effect's uniform slots), and reads of the literal keys reach them. Same output as Node.
import { run } from "./js-calls-generic-ts-helper.js";
import { defineEffect } from "./js-calls-generic-ts-lib/react.ts";
run((line: string) => console.log(line));
const glow = defineEffect({ name: "glow", capabilities: ["webgpu"], parameters: { width: { min: 0, max: 8 }, amount: { min: 0, max: 1 } } });
console.log(glow.name, glow.parameters.width.max, Object.keys(glow.parameters).join(","));
const table: Record<string, { min: number; max: number }> = { strength: { min: 0, max: 1 }, speed: { min: 0, max: 4 } };
console.log(Object.keys(table).join(","));
