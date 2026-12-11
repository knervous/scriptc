// A JavaScript array literal with holes (`[, , , x]`, esbuild's decorator helpers) is a sparse array: its holes are
// missing indices, not undefined values (`in`, Object.keys and forEach skip them), and its length is the literal's.
// (The sparse values stay in JavaScript: a TypeScript binding typed `any[]` is typed array storage, which has no holes.)
import { decoratorStart, describe, fromNullBase, trailing } from "./js-array-literal-holes-lib/holes.js";
console.log(fromNullBase());
console.log(describe(decoratorStart({ metadata: { a: 1 } })));
console.log(trailing());
