// An object that is iterable through a generator method, in a loop and in a spread: both read one generator type.
const text = "ab cd ef";
const words = { *[Symbol.iterator]() { for (let at = 0; at < text.length; at += 3) yield text.substring(at, at + 2); } };
for (const word of words) console.log("loop", word, word.length);
console.log("spread", [...words], Array.from(words).join("|"));
const counted = (n) => ({ n, *[Symbol.iterator]() { for (let i = 0; i < this.n; i++) yield i * 1.5; return "end"; } });
let sum = 0; for (const x of counted(4)) sum += x;
console.log("numbers", sum, [...counted(3)], Math.max(...counted(4)));
const lines = { *[Symbol.iterator]() { yield { text: text.substring(3), at: 3 }; yield { text: text.substring(6), at: 6 }; } };
for (const { text: t, at } of lines) console.log("records", t, at);
const it = words[Symbol.iterator](); console.log("by hand", it.next().value, JSON.stringify(it.next()), it.return().done, it.next().done);
console.log("collections", new Set([...words]).size, new Map([...words].map((w, i) => [w, i])).get("cd"));
