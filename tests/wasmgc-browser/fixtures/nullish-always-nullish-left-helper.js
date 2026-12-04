// A left operand that is always nullish: esbuild bundles `(ns as any).default ?? ns` over a namespace with no default
// export as `void 0 ?? ns_exports`. The value is the right operand (the compiled build gave undefined).
// Shaped as esbuild emits it: the module marker makes it a vendored bundle, whose checker errors (here: "the left
// operand is never nullish") do not gate the build.

// node_modules/pkg/index.js
var ns_exports = { h(x) { return "h" + x; } };

// harness.ts
var lib = void 0 ?? ns_exports;
const call = () => lib["h"](1);
let effects = 0;
const bump = () => { effects++; return undefined; };
export function run() {
  const a = bump() ?? "fallback";
  const b = null ?? 7;
  return [typeof lib, call(), a, b, effects].join(",");
}
