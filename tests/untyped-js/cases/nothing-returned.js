// @ts-nocheck
// A call that returns nothing, where a value is asked for: it runs once and counts as undefined.
var P; !function (t) { t.a = 1; t.b = (x) => x + t.a; }(P || (P = {}));
console.log("namespace", P.a, P.b(2));
let ran = 0; function nothing() { ran++; }
if (!nothing()) console.log("not", ran);
const either = nothing() || "or";
console.log(either, !!nothing(), nothing() ? 1 : 2, ran);
while (!nothing()) if (ran > 8) break;
console.log("loop", ran);
