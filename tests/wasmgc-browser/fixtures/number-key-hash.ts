// Number keys hash an int32 by one multiplication and any other double by its bits, and a lookup compares the key before it
// asks whether the entry is live: SameValueZero (NaN finds NaN, -0 finds 0), deleted and re-inserted keys, integers past
// int32, and keys that share low or high bits must all still be found, in insertion order.
const keys: number[] = [0, -0, NaN, 1, -1, 0.5, -0.5, 2147483647, -2147483648, 2147483648, 4294967296, 4294967297, 2 ** 53, 1e300, -1e300, 5e-324, Infinity, -Infinity, 1.5, 65536, 131072];
const m = new Map<number, string>(), s = new Set<number>();
for (const k of keys) { m.set(k, `v${k}`); s.add(k); }
console.log(m.size, s.size, [...m.entries()].map(([k, v]) => `${Object.is(k, -0) ? "-0" : k}=${v}`).join(" "));
for (const k of [...keys, 2, -2, 0.25, 4294967298, 2 ** 53 + 2, -NaN]) console.log(k, m.get(k), m.has(k), s.has(k));
// Deleted entries stay in their chain until the table is rebuilt: the same key again is a new entry at the end.
for (const k of [NaN, -0, 1, 4294967296, 0.5]) console.log("delete", k, m.delete(k), m.delete(k), m.has(k), m.get(k));
m.set(1, "again"); m.set(NaN, "nan again"); m.set(0, "zero again");
console.log([...m.keys()].join(), m.get(1), m.get(NaN), m.get(-0), m.size);
// Ids with their low bits clear, ids packed from two halves, and negative ones.
for (const [name, key] of [["high", (i: number) => i * 65536], ["packed", (i: number) => i * 4096 + (i & 7)], ["negative", (i: number) => -i * 3], ["half", (i: number) => i + 0.5], ["wide", (i: number) => i * 4294967296 + 7]] as [string, (i: number) => number][]) {
  const big = new Map<number, number>();
  for (let i = 0; i < 3000; i++) big.set(key(i), i);
  let sum = 0, missing = 0;
  for (let i = 0; i < 3000; i++) sum += big.get(key(i)) ?? -1;
  for (let i = 0; i < 3000; i++) if (!big.has(key(i) + 0.25)) missing++;
  for (let i = 0; i < 3000; i += 2) big.delete(key(i));
  for (let i = 0; i < 3000; i += 4) big.set(key(i), -i);
  let after = 0; for (const [k, v] of big) after += v + (k === key(Math.abs(v)) ? 0 : 1000000);
  console.log(name, big.size, sum, missing, after);
}
// The same through untyped collections, where numbers are boxed.
const um: any = new Map(), us: any = new Set();
for (const k of keys) { um.set(k, `u${k}`); us.add(k); }
for (const k of keys) console.log("untyped", k, um.get(k), us.has(k), um.get(String(k)));
for (let i = 0; i < 2000; i++) um.set(i * 1024, i);
let untyped = 0; for (let i = 0; i < 2000; i++) untyped += um.get(i * 1024); console.log(um.size, untyped);
// String keys: short, long, and past the length whose middle is sampled.
const strings = ["", "a", "é", "日本", "x".repeat(256), "x".repeat(257), "x".repeat(300) + "y" + "x".repeat(300), "x".repeat(301) + "y" + "x".repeat(299)];
const sm = new Map<string, number>(); strings.forEach((k, i) => sm.set(k, i));
console.log(strings.map((k) => sm.get(k)).join(), sm.get("b"), sm.has("x".repeat(255)), sm.size);
// A character at a position held as a double: a fraction truncates, anything outside reads "" or NaN.
class Scan { at: number; text: string; constructor(text: string, at: number) { this.text = text; this.at = at; } code(): number { return this.text.charCodeAt(this.at); } char(): string { return this.text.charAt(this.at); } }
for (const p of [0, -0, 1, 1.9, -0.5, -1, NaN, 4, 5, 6, 4294967296, 4294967297, Infinity, -Infinity, 2 ** 53]) { const scan = new Scan("a日c\ud83d\ude00", p); console.log("scan", p, scan.code(), JSON.stringify(scan.char())); }
