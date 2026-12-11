// The default order of a string array's sort and toSorted (frontend/lowering/lower-array-sort.ts, compact): random,
// sorted and descending input with repeated strings, a map's keys, holes kept last, and UTF-16 code-unit order across
// surrogates and the private-use area.
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const words: string[] = [];
for (let i = 0; i < 300; i++) words.push("w" + Math.floor(rnd() * 400).toString(36) + (i % 7 === 0 ? "\u{1F600}" : "") + (i % 11 === 0 ? "" : ""));
const sig = (xs: string[]) => { let h = 0; for (const x of xs) for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) % 1000000007; return xs.length + ":" + h; };
const sorted = words.slice().sort();
console.log("random", sig(sorted), sorted[0], sorted[sorted.length - 1]);
console.log("sorted", sig(sorted.slice().sort()));
console.log("descending", sig(sorted.slice().reverse().sort()));
const map: Record<string, number> = {};
for (const w of words) map[w] = 1;
console.log("keys", sig(Object.keys(map).sort()));
const sparse: string[] = ["b", "a"]; sparse[5] = "c";
sparse.sort();
console.log(sparse.length, JSON.stringify(sparse), 1 in sparse, 3 in sparse);
console.log(["｡", "\u{1F600}", "a", "", "\uD83D", "", "a"].sort().map((s) => s.length ? s.charCodeAt(0).toString(16) : "-").join(","));
const few = words.slice(0, 6);
console.log(few.toSorted().join(","), few.join(","), [].sort().length, ["x"].sort().join(""));
