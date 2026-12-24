// A program with a start and a later step, for --split.
export function start(n: number): number { return n + 1; }
export function later(words: string): string { return words.split(",").map((w) => w.toUpperCase()).sort().join("-"); }
console.log("first", start(2));
addEventListener("step", () => { console.log("then", later("c,a,b")); });
