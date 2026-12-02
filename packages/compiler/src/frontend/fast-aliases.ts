/* The fastMath aliases: functions of compiled-in packages that a fastMath build (the default) replaces with scriptw's
 * faster kernels, through the intrinsic substitution mechanism (intrinsic-substitutions.ts) with the "fast-f32"
 * precision. Each entry pins the package version and the function's body hash, and every build runs its equivalence
 * check, so a package update that changes the function keeps the package's own code. `fastMath: false`, math=strict or
 * SCRIPTC_WASMGC_NO_FAST_MATH=1 leaves the packages as they are. A project's own intrinsics manifest wins: an alias
 * for a function the manifest already substitutes is left out. */
import type { IntrinsicsManifest } from "./intrinsic-substitutions.js";

/** The equivalence check's inputs for a 4×4 product at offsets (dst, a, b), with aliased and overlapping storage. */
const MAT4_PRODUCT_CASES = [
  { args: ["f32|f64[48]", "int:0,16,32", "f32|f64[48]", "int:0,16,32", "f32|f64[48]", "int:0,16,32"] },
  { args: ["f32|f64[64]", "int:0,16,32,48", "=0", "int:0,16,32,48", "f32|f64[64]", "int:0,16,32,48"] },
  { args: ["f32|f64[64]", "int:0,16,32,48", "f32|f64[64]", "int:0,16,32,48", "=0", "int:0,4,16,20,48"] },
  { args: ["f32|f64[16]", "int:0", "=0", "int:0", "=0", "int:0"] },
  { args: ["f32|f64[20]", "int:0,3,8", "f32|f64[20]", "int:0,5", "f32|f64[20]", "int:0,1"] },
];

export const FAST_ALIASES: IntrinsicsManifest = {
  substitutions: [
    {
      // Babylon Lite's matrix product: camera view-projection, skeleton bones (three per bone per frame), hierarchy
      // instance pools, glTF parent transforms. Four f32 lanes per column on all-f32 storage; f64 storage stays exact.
      package: "@babylonjs/lite",
      version: ">=1.42.0 <1.44.0",
      module: "lib/math/multiply-mat4-into-buffer.js",
      export: "multiplyMat4IntoBuffer",
      with: "scriptw/math3d#mat4MulIntoFast",
      precision: "fast-f32",
      ulps: 8,
      body: "sha256:7acce270a725f59f86219ffad6557e529f9bad628a53e775cf92fb2c7f80203d",
      check: { cases: MAT4_PRODUCT_CASES },
    },
  ],
};

/** The packages FAST_ALIASES names (a build that compiles none of them in plans nothing). */
export const FAST_ALIAS_PACKAGES: ReadonlySet<string> = new Set((FAST_ALIASES.substitutions ?? []).map((e) => e.package));
