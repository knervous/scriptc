// Array.prototype.with with a unit value: a literal undefined or null, or a
// call that returns undefined (evaluated once, for its effects), writes that
// value into the copy; the receiver is unchanged and the index is checked.
let calls = 0;
function nothing(): undefined {
  calls++;
  return undefined;
}
const n: (number | null | undefined)[] = [1, 2];
const a = n.with(0, nothing());
console.log(JSON.stringify(a), calls, 0 in a, a[0] === undefined, JSON.stringify(n));
console.log(JSON.stringify(n.with(1, null)), JSON.stringify(n.with(-1, undefined)));
const words: (string | undefined)[] = ["x", "y"];
console.log(JSON.stringify(words.with(0, undefined)), words[0]);
try {
  n.with(2, undefined);
} catch (e) {
  console.log(e instanceof RangeError);
}
