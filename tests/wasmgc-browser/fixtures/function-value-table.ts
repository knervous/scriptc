// Functions without captures, used as values: each is one value for the whole program, made on first use from tables of its code,
// name and length (SCRIPTC_WASMGC_NO_FUNCTION_VALUE_TABLE=1: a global and a function per value). Identity, calls through values of
// many signatures, own properties, and more functions of one signature than a typed closure table fills one by one.
type Op = (a: number, b: number) => number;
const add: Op = (a, b) => a + b;
const sub: Op = (a, b) => a - b;
function mul(a: number, b: number): number { return a * b; }
function named(first: string, second = "x"): string { return `${first}-${second}`; }
const ops: Record<string, Op> = { add, sub, mul, max: Math.max, first: (a) => a, second: (_a, b) => b };
const table: Op[] = [
  (a, b) => a + b, (a, b) => a + b * 2, (a, b) => a + b * 3, (a, b) => a + b * 4, (a, b) => a + b * 5, (a, b) => a + b * 6,
  (a, b) => a + b * 7, (a, b) => a + b * 8, (a, b) => a + b * 9, (a, b) => a + b * 10, (a, b) => a + b * 11, (a, b) => a + b * 12,
  (a, b) => a + b * 13, (a, b) => a + b * 14, (a, b) => a + b * 15, (a, b) => a + b * 16, (a, b) => a + b * 17, (a, b) => a + b * 18,
  (a, b) => a + b * 19, (a, b) => a + b * 20, (a, b) => a + b * 21, (a, b) => a + b * 22, (a, b) => a + b * 23, (a, b) => a + b * 24,
];
console.log(table.map((f) => f(1, 1)).join(), table.reduce((s, f, i) => s + f(i, 2), 0));
for (const [name, op] of Object.entries(ops)) console.log(name, op(6, 3));

const again = (): Op[] => [add, sub, mul];
console.log(again().every((f, i) => f === again()[i]), add === sub, again()[2] === mul, ops.mul === mul);
const pick = (n: number): Op => n ? (a, b) => a * 10 + b : mul;
console.log(pick(1)(2, 3), pick(0)(2, 3), pick(0) === mul);

/* Other signatures, a default, a rest parameter, no result, a value that takes a function. */
const say: (s: string) => void = (s) => console.log("say", s);
const sum = (...ns: number[]): number => ns.reduce(add, 0);
const twice = (f: (n: number) => number, n: number): number => f(f(n));
say(named("a")); say(named("a", "b"));
console.log(sum(), sum(1, 2, 3), twice((n) => n * n, 3), ["c", "a", "b"].sort((x, y) => (x < y ? -1 : 1)).join(""));

/* Untyped code sees one function object: its name, its length, and what is put on it. */
const seen: any[] = [add, sub, mul, named, say, sum];
console.log(seen.map((f) => `${typeof f}:${f.name}/${f.length}`).join(" "));
const same: any[] = [mul, again()[2], add];
seen[2].note = "kept";
console.log(same.map((f) => f.note).join());
const map = new Map<unknown, string>([[add, "add"], [mul, "mul"]]);
console.log(map.get(ops.add), map.get(again()[2]), map.get(sub));

class Counter { static made = 0; n = 0; step(): number { return ++this.n; } static make(): Counter { Counter.made++; return new Counter(); } }
const make = Counter.make, step = Counter.prototype.step;
const c = make();
console.log(step.call(c), step.call(c), c.n, Counter.made, step === Counter.prototype.step, make === Counter.make);
export {};
