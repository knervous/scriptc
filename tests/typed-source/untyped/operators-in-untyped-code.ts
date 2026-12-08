// Operators, Object's functions, delete and spread arguments over values whose types have no typed form of them.
class A { kind = "a"; n = 1; go(...xs: number[]): number { return xs.length + this.n; } }
class B { kind = "b"; extra = 2; go(...xs: number[]): number { return -xs.length; } }
interface Rec { a: number; b?: string; c: { d: number } }
function wipe<T extends object>(target: T, source: T): void { for (const key in source) { if (source[key] === null) delete target[key]; else target[key] = source[key]; } }
const t1: Record<string, number | null> = { a: 1, b: 2 }; wipe(t1, { a: null, c: 3 }); console.log(JSON.stringify(t1));
const has = (x: A | B | Rec): string => "extra" in x ? "B" : "go" in x ? "A" : "rec";
console.log(has(new A()), has(new B()), has({ a: 1, c: { d: 2 } }));
const r: Rec = { a: 1, c: { d: 2 } };
const fns = { go: new A() }; const nums = [1, 2, 3];
console.log(fns.go.go(...nums), fns.go.go(0, ...nums, 4), Math.max(...nums), ...nums);
function log(first: string, ...rest: unknown[]): string { return first + rest.length; }
const args: [string, ...unknown[]] = ["n", 1, "two"]; console.log(log(...args), log("m", ...nums));
const win: { id?: number; tag: string } = { tag: "w" }; Object.defineProperty(win, "id", { get: () => 42 }); console.log(win.id, win.tag);
const eq = (a: A | string | undefined, b: B | string | null): boolean => (a as unknown) === b; console.log(eq("s", "s"), eq(undefined, null));
