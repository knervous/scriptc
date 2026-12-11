// Training run for fixtures/js-pgo-ctor-guards.ts: Cell objects only, int tags.
import { Cell, chain, walk, retag } from "../fixtures/js-pgo-ctor-guards-helper.js";
const head = chain(6, 4, Cell);
for (let i = 0; i < 3; i++) console.log(walk(head));
console.log(retag(head, 7), walk(head));
