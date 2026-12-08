// String.prototype.substr: a negative start counts from the end, the length is cut to what is left, and fractions, NaN,
// infinities and a missing length convert as ToIntegerOrInfinity does.
const word: string = ["abc", "def"].join("");
const cut = (start: number, length?: number): string => `[${word.substr(start, length)}]`;
console.log(cut(1, 3), cut(0), cut(2), cut(-2), cut(-2, 1), cut(-20, 2), cut(9), cut(4, 100), cut(6, 1));
console.log(cut(NaN, 2), cut(1, NaN), cut(2, -1), cut(1.9, 2.9), cut(-1.5), cut(-Infinity, 2), cut(Infinity), cut(1, Infinity), cut(2, undefined));
let rest = word;
while (rest.length > 0) { console.log(rest.substr(0, 4)); rest = rest.substr(4); }
const maybe = (s: string | undefined): string | undefined => s?.substr(1, 2);
console.log(maybe(word), maybe(undefined), "héllo\u{1F600}!".substr(-3, 2) === "\u{1F600}");
