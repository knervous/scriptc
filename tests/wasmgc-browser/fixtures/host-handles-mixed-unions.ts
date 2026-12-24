// @options: {"hostHandles": true}
// Unions of strings with numbers, booleans and records on a host whose own strings are GC objects (the native host): strings made at run time beside
// literals, told apart, compared, tested for truth, as keys, and back out of untyped code.
type Value = number | string | boolean | null | { id: number };
const joined = [1, 2].join(), text = "a" + String(12), empty = text.slice(3), record = { id: 7 };
const values: Value[] = [joined, text, empty, "lit", "", 0, 12, NaN, true, false, null, record];

function kind(v: Value): string {
  if (typeof v === "string") return "string:" + v.length;
  if (typeof v === "number") return "number:" + (v + 1);
  if (typeof v === "boolean") return "boolean:" + !v;
  return v === null ? "null" : "record:" + v.id;
}
for (const v of values) console.log(kind(v), v ? "truthy" : "falsy", v === null ? "-" : typeof v === "object" ? v.id : String(v));

const same = (a: Value, b: Value): boolean => a === b;
console.log(same(joined, "1," + String(2)), same(text, "a12"), same(empty, ""), same(text, 12), same("12", String(12)), same(12, "12"), same(record, record), same(record, { id: 7 }), same(NaN, NaN), same(null, empty));

const counts = new Map<number | string | undefined, number>();
for (const key of ["12", String(12), 12, text.slice(1), undefined, "", empty, 0]) counts.set(key, (counts.get(key) ?? 0) + 1);
console.log([...counts].map(([key, n]) => typeof key + " " + key + " " + n).join("|"));

const open: unknown[] = values.slice(0, 7), back: string[] = [];
for (const v of open) back.push(typeof v === "string" ? "s" + v : typeof v === "number" ? "n" + v : "?");
console.log(back.join("|"), values.indexOf("a" + 12), values.includes([1, 2].join()));
