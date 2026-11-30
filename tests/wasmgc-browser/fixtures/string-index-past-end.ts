// @options: {"experimentalUndefinedSlots": true}
// With experimentalUndefinedSlots, a string index read the checker types as `string` (noUncheckedIndexedAccess off) answers JavaScript's value:
// undefined past the end, at a negative or fractional index and at NaN, a one-character string otherwise. Optional
// chains and `??` see the undefined, comparisons and templates print it, and a member read of it throws Node's TypeError.
const text = "héllo";
let joined = "";
for (let i = 0; i < text.length; i++) joined += text[i] + ".";
console.log(joined);
for (const i of [0, 4, 5, 9, -1, 1.5, NaN]) {
  const c = text[i];
  console.log(i, c === undefined, typeof c, `${c}`, c ?? "fallback", c?.toUpperCase() ?? "none");
}
const len = (s: string): number => s.length;
try {
  console.log(len(text[2]));
  console.log(len(text[7]));
} catch (e) {
  console.log((e as Error).name);
}
let count = 0;
for (let i = 0; text[i] !== undefined; i++) count++;
console.log(count, text[text.length - 1], text[text.length]);
