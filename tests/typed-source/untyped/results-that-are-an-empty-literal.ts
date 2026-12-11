// A function that answers `{}` beside other values, and an empty literal that gets members later.
export {};
function maybe(n: number) { return n ? {} : null; }
function kinds(n: number) { switch (n) { case 0: return 5; case 1: return "x"; case 2: return [1]; default: return {}; } }
console.log(maybe(1) === null, maybe(0), kinds(0), kinds(1), JSON.stringify(kinds(2)), JSON.stringify(kinds(3)), typeof kinds(0), typeof kinds(1));
const empty = {};
const open: Record<string, unknown> = empty;
open.x = 1;
console.log(JSON.stringify(empty));
function either(n: number) { return n ? { p: 1 } : {}; }
console.log(either(1).p, either(0).p, JSON.stringify(either(0)));
