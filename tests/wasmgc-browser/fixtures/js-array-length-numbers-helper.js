// @ts-nocheck
const below = (i, a) => i < a.length, atMost = (i, a) => i <= a.length, above = (i, a) => i > a.length, atLeast = (i, a) => i >= a.length;
const longer = (a, b) => a.length > b.length, past = (a, i) => a.length <= i;
const empty = (a) => a.length === 0, three = (a) => 3 === a.length, filled = (a) => a.length !== 0, sameLength = (a, b) => a.length === b.length;
const last = (a) => a.length - 1, twice = (a) => a.length * 2, plus = (a) => a.length + 1, before = (a) => "n" + a.length, negated = (a) => -a.length;
const count = (a) => { let n = 0; for (let i = 0; i < a.length; i++) n++; return n; };
const sum = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
const backwards = (a) => { let s = ""; for (let i = a.length - 1; i >= 0; i--) s += a[i]; return s; };
const grows = (a) => { let n = 0; for (let i = 0; i < a.length; i++) { if (i < 3) a.push(i); n++; } return [n, a.length]; };
const shrinks = (a) => { let n = 0; for (let i = 0; i < a.length; i++) { a.pop(); n++; } return [n, a.length]; };
const biggest = (a) => { let m = -1; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
/** The length is read before what follows it runs, and after what precedes it. */
const pushed = (a, f) => [a.length === f(a), a.length < f(a), f(a) === a.length, f(a) > a.length, a.length - f(a), f(a) - a.length, a.length];
const push = (a) => { a.push(0); return a.length; };
class Held { constructor(n) { this.n = n; } bump() { this.n = this.n + 1; return this.n; } same() { return [this.n === this.bump(), this.n < this.bump(), this.bump() === this.n, this.n - this.bump()]; } }
export function run(log) {
  const text = (v) => Array.isArray(v) ? `[${v.map(text).join(" ")}]` : typeof v === "bigint" ? `${v}n` : typeof v === "string" ? JSON.stringify(v) : Object.is(v, -0) ? "-0" : String(v);
  const tried = (f) => { try { return text(f()); } catch (e) { return e.constructor.name; } };
  const reads = [];
  const receivers = [
    ["array", [1, 2, 3]], ["empty", []], ["mixed", ["a", null, 2.5]], ["sparse", (() => { const a = [1]; a[4] = 2; return a; })()],
    ["string", "héy"], ["bytes", new Uint8Array(3)], ["floats", new Float64Array([0.5, 1.5, 2.5])],
    ["object", { length: 3, 0: 1, 1: 2, 2: 3 }], ["fraction", { length: 2.5, 0: 1, 1: 2, 2: 3 }], ["text length", { length: "3", 0: 1, 1: 2, 2: 3 }], ["no length", {}],
    ["null length", { length: null }], ["NaN length", { length: NaN }], ["-0 length", { length: -0 }], ["BigInt length", { length: 3n, 0: 1, 1: 2, 2: 3 }],
    ["valueOf", { length: { valueOf() { reads.push("v"); return 2; } }, 0: 1, 1: 2 }], ["getter", { get length() { reads.push("g"); return 2; }, 0: 1, 1: 2 }],
    ["function", (a, b, c) => a], ["number", 5], ["true", true], ["null", null], ["undefined", undefined],
  ];
  for (const pair of receivers) {
    const name = pair[0], a = pair[1];
    log(`${name}: ${[below, atMost, above, atLeast].map((f) => tried(() => f(3, a))).join(" ")} | ${tried(() => below("2", a))} ${tried(() => below(undefined, a))} ${tried(() => below(2n, a))} | ` +
      `${tried(() => past(a, 3))} ${tried(() => longer(a, [1, 2]))} ${tried(() => longer([1, 2], a))} | ${[empty, three, filled].map((f) => tried(() => f(a))).join(" ")} ${tried(() => sameLength(a, [7, 8, 9]))} | ` +
      `${[last, twice, plus, before, negated].map((f) => tried(() => f(a))).join(" ")} | ${tried(() => count(a))} ${tried(() => sum(a))} ${tried(() => backwards(a))} ${tried(() => biggest(a))}`);
  }
  log(`reads ${reads.length} ${reads.join("")}`);
  log(`changing: ${tried(() => grows([9]))} ${tried(() => shrinks([1, 2, 3, 4, 5]))} ${tried(() => pushed([1, 2], push))}`);
  log(`field: ${tried(() => new Held(1).same())} ${tried(() => new Held("1").same())}`);
}
