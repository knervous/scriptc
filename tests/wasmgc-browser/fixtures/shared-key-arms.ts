// @native-any-only: computed members of class instances and Reflect over them, in untyped code
// A run of tests of one key against names (`if (k === "a") ...; if (k === "b") ...`), the form of a class's tables for computed
// members, gives names that do the same one body (SCRIPTC_WASMGC_NO_SHARED_KEY_ARMS=1: one each). Each name still answers as
// itself: fields, methods, accessors, inherited members, names the class lacks, methods the instance hides, and the
// program's own chains, whose equal arms may fall through, count, or name their key.
class Base {
  id = 1;
  title = "base";
  open: boolean | undefined = undefined;
  get size(): number { return this.id * 10; }
  set size(v: number) { this.id = v / 10; }
  get kind(): string { return `kind-${this.title}`; }
  first(): string { return `first ${this.id}`; }
  second(): string { return `second ${this.title}`; }
  third(n = 0): number { return this.id + n; }
}
class Child extends Base {
  extra: number[] = [1, 2];
  title = "child";
  first(): string { return `child ${super.first()}`; }
  fourth(): number { return this.extra.length; }
}
const names = ["id", "title", "open", "size", "kind", "first", "second", "third", "extra", "fourth", "constructor", "toString", "none", ""];
for (const make of [() => new Base(), () => new Child()]) {
  const typed = make(), o: any = typed;
  console.log(names.map((n) => `${n}:${typeof o[n]}`).join(" "));
  console.log(names.map((n) => Number(n in o)).join(""), names.map((n) => Number(Object.hasOwn(o, n))).join(""), names.map((n) => Number(o.hasOwnProperty(n))).join(""));
  for (const n of ["first", "second", "third"]) console.log(n, o[n](), o[n] === o[n], o[n] === (Base.prototype as any)[n]);
  for (const n of ["id", "size", "title"]) { o[n] = n === "title" ? "set" : 7; console.log(n, o[n], typed.id, typed.title, o.kind); }
  console.log(Reflect.get(o, "size"), Reflect.get(o, "id"), Reflect.has(o, "third"), Reflect.has(o, "none"));
}

/* Chains the program writes: equal arms, arms equal up to the last statement, a fall through to the next test. */
let calls = 0;
const count = (): boolean => { calls++; return calls % 2 === 0; };
function group(k: string): string {
  if (k === "a") return "vowel";
  if (k === "b") return "other";
  if (k === "e") return "vowel";
  if (k === "i") return "vowel";
  if (k === "c") return "other";
  if (k === "quoted") return "it is 'quoted'";
  if (k === "plain") return "it is 'plain'";
  return `none of them: ${k}`;
}
console.log(["a", "b", "c", "e", "i", "quoted", "plain", "z", "it"].map(group).join(" | "));
function steps(k: string): string {
  const seen: string[] = [];
  if (k === "one") { if (count()) seen.push("even"); seen.push("one"); }
  if (k === "two") { if (count()) seen.push("even"); seen.push("two"); }
  if (k === "three") { if (count()) seen.push("even"); seen.push("three"); }
  if (k === "four") { if (count()) seen.push("even"); seen.push("four"); }
  if (k === "five") { if (count()) return "left early"; seen.push("five"); }
  seen.push("end");
  return seen.join("+");
}
console.log(["one", "two", "three", "four", "five", "six", "five", "one"].map(steps).join(" "), calls);
function numbers(k: string): number {
  if (k === "nan") return NaN;
  if (k === "inf") return Infinity;
  if (k === "low") return -Infinity;
  if (k === "zero") return 0;
  if (k === "minus") return -0;
  return 1;
}
console.log(["nan", "inf", "low", "zero", "minus", "x"].map((k) => { const v = numbers(k); return Object.is(v, -0) ? "-0" : String(v); }).join());
export {};
