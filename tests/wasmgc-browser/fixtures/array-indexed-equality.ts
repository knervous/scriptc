// `a[i] === b[j]` over primitive arrays compares the two reads as JavaScript does: a read with no element (out of
// range, negative, fractional, NaN, a hole, a present undefined) is undefined, two such reads are equal, NaN is not
// equal to itself, -0 equals 0, strings compare by content; the receivers and indices evaluate left to right.
function numbers(a: number[], b: number[], i: number, j: number): string {
  return `${a[i] === b[j] ? "T" : "F"}${a[i] !== b[j] ? "t" : "f"}`;
}
function strings(a: string[], b: string[], i: number, j: number): string {
  return a[i] === b[j] ? "T" : "F";
}
function booleans(a: boolean[], b: boolean[], i: number, j: number): string {
  return a[i] === b[j] ? "T" : "F";
}
const a = [0, -0, NaN, Infinity, 3];
const b = [0, -0, NaN, Infinity, 4];
const indices = [0, 1, 2, 3, 4, 8, -1, 1.5, NaN, Infinity, 4294967295];
let out = "";
for (const i of indices) for (const j of indices) out += numbers(a, b, i, j);
console.log(out);
const empty: number[] = [];
const sparse: number[] = [];
sparse[1] = empty[0];
sparse[2] = 0;
sparse[3] = NaN;
out = "";
for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out += numbers(sparse, sparse, i, j);
console.log(out);
out = "";
for (let i = -1; i < 5; i++) for (let j = -1; j < 5; j++) {
  out += strings(["", "é", "┌", "same"], ["", "e", "┌", "same"], i, j);
  out += booleans([false, true], [false, true], i, j);
}
console.log(out);
let trace = "";
const text = ["left".repeat(20)];
function receiver(label: string): string[] {
  trace += label;
  return text;
}
function index(label: string): number {
  trace += label;
  return 0;
}
function replace(): string[] {
  trace += "R";
  text[0] = "right".repeat(20);
  return text;
}
console.log(receiver("L")[index("i")] === replace()[index("j")], trace);
