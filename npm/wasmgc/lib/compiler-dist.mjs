// Where the compiler is: beside this package in the published package (packages/compiler/dist under its root, as
// scripts/assemble.mjs stages it), or the repository's own in a source checkout, where this package is npm/wasmgc and
// the compiler is built in place (`pnpm install && pnpm -r build`). Node only.
import fs from "node:fs";

const packaged = new URL("../packages/compiler/dist/", import.meta.url);
const checkout = new URL("../../../packages/compiler/dist/", import.meta.url);

/** The compiler's dist directory, as a URL ending in a slash. */
export const compilerDist = fs.existsSync(new URL("index.js", packaged)) ? packaged : checkout;

/** The compiler's package directory (its package.json and dist), as a URL ending in a slash. */
export const compilerPackage = new URL("../", compilerDist);

/** Whether this is a source checkout rather than the published package. */
export const fromCheckout = compilerDist === checkout;
