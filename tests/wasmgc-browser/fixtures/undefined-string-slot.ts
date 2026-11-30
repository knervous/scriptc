// @options: {"experimentalUndefinedSlots": true}
// JavaScript's undefined reaching a slot declared `string`: a string read past the end and an array element past
// the end returned through a declared result, a field, a parameter. The
// slot holds undefined: it compares, concatenates, stringifies and typeofs as Node's undefined does, crosses into
// untyped code and back unchanged, and a member read of it throws Node's TypeError.
const text = "abc";
const words = ["a", "b"];
const charAt = (i: number): string => text[i];
const wordAt = (i: number): string => words[i];
function describe(v: string): string {
  return [v === undefined, v == null, v === "", typeof v, String(v), `${v}`, "<" + v + ">", v < "b", JSON.stringify({ v }), JSON.stringify([v])].join(" ");
}
console.log(describe(charAt(1)));
console.log(describe(charAt(7)));
console.log(describe(wordAt(1)));
console.log(describe(wordAt(5)));
class Box { s: string; constructor(s: string) { this.s = s; } }
const box = new Box(wordAt(9));
console.log(describe(box.s), box.s === wordAt(9));
const round = (v: string): unknown => v;
console.log(round(wordAt(9)) === undefined, typeof round(wordAt(9)), describe(round(wordAt(9)) as string));
console.log(wordAt(9) ?? "fallback", wordAt(0) ?? "fallback", wordAt(9) || "falsy");
try { console.log(wordAt(9).length); } catch (e) { console.log("member", (e as Error).name); }
try { console.log(charAt(9).toUpperCase()); } catch (e) { console.log("method", (e as Error).name); }
console.log([wordAt(0), wordAt(9)].join("-"), [wordAt(9)].length);
