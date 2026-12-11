// Training run for fixtures/js-pgo-class-guards.ts: Leaf objects at describe and bump, Leaf and Branch at weigh.
import { Leaf, Branch, describe, bump, weigh } from "../fixtures/js-pgo-class-guards-helper.js";
const leaves = [new Leaf(1, 2), new Leaf(2, 3), new Leaf(3, 5)];
for (let r = 0; r < 3; r++) { for (const l of leaves) { describe(l); bump(l, 1); } }
console.log(weigh([...leaves, new Branch(9, leaves)]), describe(leaves[0]));
