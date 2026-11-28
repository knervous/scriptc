// JSON.stringify of typed records and arrays whose values are checked-dynamic (`unknown` index-signature values, an
// `unknown` field): each value serializes as JSON does, nested objects and arrays included, an undefined or function
// value drops from an object and is null in an array, and with an indent the nested text lines up at its depth.
interface Pricing {
  input?: string;
  [key: string]: unknown;
}
const p: Pricing = { input: "1" };
p["tiers"] = [1, { up: 10, rate: 0.5 }, "x"];
p["meta"] = { tags: ["a", "b"], on: true, none: null };
p["skip"] = undefined;
console.log(JSON.stringify(p));
console.log(JSON.stringify(p, null, 2));
type Row = { id: number; extra: unknown };
const rows: Row[] = [{ id: 1, extra: { deep: [[1, 2], { z: "q" }] } }, { id: 2, extra: undefined }, { id: 3, extra: "s" }];
console.log(JSON.stringify(rows));
console.log(JSON.stringify(rows, null, "--"));
const values: unknown[] = [1, undefined, () => 1, { k: [] }, []];
console.log(JSON.stringify({ values }, null, 1));
