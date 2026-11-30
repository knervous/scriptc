// @options: {"experimentalUndefinedSlots": true}
// JavaScript's undefined reaching a slot declared `number` (SCRIPTC_WASMGC_UNDEFINED_SLOTS=1): an element read past
// the end returned through a declared result, a missing dictionary key from untyped data, a parameter, a field. The
// slot holds undefined: it compares, adds, stringifies and typeofs as Node's undefined does, and crosses into untyped
// code and back unchanged.
const xs = [1, 2, 3];
const at = (i: number): number => xs[i];
function describe(v: number): string {
  return [v === undefined, v == null, typeof v, String(v), `${v}`, v + 1, v * 2, v > 0, v < 0, Number.isNaN(v), JSON.stringify({ v }), JSON.stringify([v])].join(" ");
}
console.log(describe(at(1)));
console.log(describe(at(7)));
const fromData = (raw: unknown): number => (raw as Record<string, number>)["missing"]!;
console.log(describe(fromData(JSON.parse('{"present":1}'))));
class Box { n: number; constructor(n: number) { this.n = n; } }
const box = new Box(at(9));
console.log(describe(box.n), box.n === at(9));
const round = (v: number): unknown => v;
const back = round(at(9)) as number;
console.log(round(at(9)) === undefined, typeof round(at(9)), describe(back));
let total = 0;
for (let i = 0; i < 5; i++) total += at(i) ?? 10;
console.log(total);
