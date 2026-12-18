// @options: {"experimentalUndefinedSlots": true}
// @known-defect(engine,native,native-any): JSON null or an untyped null reaching a slot declared `number` throws at the checked boundary ("expected number"). Undefined has a reserved NaN in f64 slots because it reads as NaN in arithmetic anyway; null reads as 0 (`null + 1 === 1`), so a reserved null NaN would need a test on every arithmetic use of a declared number. Native dyn keeps them apart: the null reference is undefined, the $dyn.null box is JS null.
// @known-defect-expect(engine): run: exit:1 value from JavaScript does not match the expected union (f64 | undefinedT): got object
// (engine: an index-signature read is `number | undefined` since upstream's model, so the page's null meets that union's exit, not the number slot's)
// @known-defect-expect: run: exit:1 expected number
// JavaScript's null reaching a slot declared `number`, from JSON and from untyped code: it is null, not undefined and
// not NaN. `null + 1` is 1, typeof is "object", it stringifies as "null", and JSON writes it as null.
function describe(v: number): string {
  return [v === null, v === undefined, v == null, typeof v, String(v), `${v}`, v + 1 === 1, v * 2, v > -1, v < 1, Number.isNaN(v), JSON.stringify({ v }), JSON.stringify([v])].join(" ");
}
const fromJson = (raw: unknown): number => (raw as Record<string, number>)["n"]!;
console.log(describe(fromJson(JSON.parse('{"n":null}'))));
const parsed = JSON.parse('[null, 2]') as number[];
console.log(describe(parsed[0]!), describe(parsed[1]!));
const untyped: unknown = (() => { const o: any = {}; o.n = null; return o; })();
console.log(describe((untyped as { n: number }).n));
class Box { n: number; constructor(n: number) { this.n = n; } }
const box = new Box(fromJson(JSON.parse('{"n":null}')));
console.log(describe(box.n));
const round = (v: number): unknown => v;
console.log(round(box.n) === null, typeof round(box.n), JSON.stringify([round(box.n)]));
let sum = 0;
for (const v of JSON.parse('[1, null, 3]') as number[]) sum += v;
console.log(sum);
