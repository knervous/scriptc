// Array.prototype.with whose value may be undefined: the copy holds a present undefined at that index (the receiver
// unchanged, the index checked as for any value), or the value itself when it is defined.
function maybe(n: number): number | undefined {
  return n > 0 ? n : undefined;
}
const a: (number | undefined)[] = [1, 2, 3];
const b = a.with(1, maybe(0));
console.log(b.length, b[1] === undefined, 1 in b, String(a), JSON.stringify(b));
const c = a.with(-1, maybe(7));
console.log(JSON.stringify(c), JSON.stringify(a.with(0, maybe(-1))));
const words: (string | undefined)[] = ["x", "y"];
const w = words.with(0, undefined);
console.log(JSON.stringify(w), 0 in w, words[0]);
try {
  a.with(3, maybe(0));
} catch (e) {
  console.log(e instanceof RangeError);
}
let calls = 0;
function nothing(): undefined {
  calls++;
  return undefined;
}
const n: (number | null | undefined)[] = [1, 2];
console.log(JSON.stringify(n.with(0, nothing())), calls, JSON.stringify(n.with(1, null)), 0 in n.with(0, undefined));
