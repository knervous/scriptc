// Adapters from the Matrix4 methods of three.js to scriptw/math3d kernels, for recipes/three.intrinsics.json. A method's
// substitute takes the receiver first. three.js keeps a matrix in `elements`, a plain 16-element Array.
import { mat4MulElements } from "../../../packages/intrinsics/math3d.ts";

interface Matrix4Like { elements: number[] }

/** Matrix4.prototype.multiplyMatrices(a, b): this = a × b, every input element read before the first write. */
export function multiplyMatrices<T extends Matrix4Like>(self: T, a: Matrix4Like, b: Matrix4Like): T {
  mat4MulElements(self.elements, a.elements, b.elements);
  return self;
}
