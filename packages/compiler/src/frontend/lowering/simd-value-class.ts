import * as ts from "../ts7/adapter.js";
import { intrinsicPragma } from "../../ir/intrinsic-libraries.js";
import type { Lowerer } from "./lowerer.js";

/** Whether `className` is the SIMD library's `v128` class (`@scriptc-intrinsics simd`, or the library's own file name),
 * named as the WasmGC emitter names it (backend/wasmgc/simd.ts: `<tag>v128`). On WasmGC its values are the wasm v128
 * value type, never an object: no dynamic class table may take it (a property, method or construction arm casts to
 * a struct the emitter does not have, and the module fails validation). Babylon Lite and three.js reach the library
 * under the "wasmgc" condition. */
export function isSimdValueClassName(lowerer: Lowerer, className: string): boolean {
  if (!className.endsWith("v128")) return false;
  for (const [sf, tag] of lowerer.fileTag) {
    if (className !== `${tag}v128`) continue;
    return (ts.sourceTextIncludes(sf, "@scriptc-intrinsics") && intrinsicPragma(sf.text)?.library === "simd") ||
      sf.fileName.endsWith("/simd.intrinsics.ts");
  }
  return false;
}
