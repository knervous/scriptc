const text = "abc";
const words = ["a", "b"];
const charAt = (i: number): string => text[i];
const wordAt = (i: number): string => words[i];
console.log(charAt(1), wordAt(1));
console.log(charAt(7) === undefined, wordAt(7) === undefined);
