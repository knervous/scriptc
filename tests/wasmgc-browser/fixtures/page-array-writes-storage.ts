// @native-only: engine dyn has no typed call of a page function that answers an interface
// Writes to page typed arrays over other storage reach the page as page-array-writes.ts's do: over shared memory, over
// part of a buffer, and (nothing to write) over a buffer that was transferred away; element by element, by a loop and by
// the SIMD library's stores.
import { f32x4, v128 } from "../../../packages/simd/simd.intrinsics.ts";
interface Stored { readonly shared: Float32Array; readonly plain: Float32Array; readonly offset: Float32Array; transfer(): void; seen(): string }
declare function auditStoredArrays(): Stored;
const s = auditStoredArrays(), see = (label: string): void => { console.log(label, s.seen()); };
const { shared, plain, offset } = s;
const ramp = (x: Float32Array, by: number): void => { for (let i = 0; i < x.length; i++) x[i] = i * by; };
const store = (x: Float32Array, at: number, v: number): void => { v128.store(x, at, f32x4.splat(v)); };

ramp(shared, 2); ramp(plain, 3); ramp(offset, 4); see("loops");
shared[1] = 0.5; plain[2] = 1.5; offset[3] = 2.5; see("elements");
offset.set([7, 8], 2); offset.fill(9, 0, 1); see("set and fill");
for (const x of [shared, plain, offset]) store(x, 0, 6); see("vector stores");
store(plain, 2, 5); see("vector store at an index");
s.transfer(); plain[0] = 1; ramp(plain, 2); see("transferred away");
