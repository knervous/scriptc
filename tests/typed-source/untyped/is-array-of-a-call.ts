// Array.isArray of a computed value, where the types already say what it is.
interface Language { id: string; aliases?: string[] }
let reads = 0;
const language: Language = { id: "a", aliases: ["b"] };
function aliases(): string[] { reads++; return language.aliases!; }
function pick(n: number): string | string[] | { group: string[] } { reads++; return n === 0 ? "s" : n === 1 ? ["x", "y"] : { group: ["z"] }; }
console.log(Array.isArray(aliases()), Array.isArray([1, 2].map((x) => x + 1)), Array.isArray(language.id.toUpperCase()));
console.log([0, 1, 2].map((n) => Array.isArray(pick(n))).join(), reads);
if (typeof language.aliases !== "undefined" && Array.isArray(language.aliases)) console.log(language.aliases.length);
