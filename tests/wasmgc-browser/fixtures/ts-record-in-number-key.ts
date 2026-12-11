// `k in record` with a key typed as a string, a number or either: the record's own lookup answers the key's string
// form, as JavaScript's ToPropertyKey gives it (`2 in r` asks for "2", -0 for "0", 1e21 for "1e+21"); a key the
// lowering widened past its type (`string | undefined` from an unchecked argument) asks for "undefined"
// (frontend/lowering/lower-exprs.ts lowerRuntimeKeyIn).
const items: Record<string, number> = { a: 1, "2": 2, "1e+21": 3, NaN: 4 };
const keys: (string | number)[] = ["a", 2, "2", 3, "b", 2.5, -0, 1e21, NaN];
const out: string[] = [];
for (const k of keys) out.push(String(k) + ":" + (k in items));
console.log(out.join(" "));
const sparse: Record<number, string> = { 1: "one", 1.5: "x" };
function has(k: number): boolean { return k in sparse; }
console.log(has(1), has(1.5), has(2), 0.5 + 1 in sparse);
const cells = "a;b".split(";");
function present(sku: string): boolean { return sku in items; }
items["undefined"] = 0;
console.log(present(cells[0]), present(cells[1]), present(cells[9]));
