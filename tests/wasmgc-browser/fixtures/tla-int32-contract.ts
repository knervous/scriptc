// @known-defect(engine, native, native-any): a module with top-level await refuses every Int32 contract write, even a literal 0 (SC7002), so the Int32 locals below do not build
// @known-defect-expect: compile: is not provably an int32: '0'
// Int32 contract locals in a module that also has a top-level await. Without the await the module builds and prints
// what Node prints; with it, the contract checker refuses each write to the locals.
import type { Int32 } from "../../../packages/intrinsics/int.ts";

let h: Int32 = 0;
for (let i: Int32 = 0; i < 10; i++) h = (h + i) | 0;
await Promise.resolve();
console.log("h", h);
