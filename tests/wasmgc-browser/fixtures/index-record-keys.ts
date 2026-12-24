// @native-only: the engine model has no delete on an untyped value
// Records with an index signature: `delete` through an untyped reference or on the page takes the key away for every reader
// (SCRIPTC_WASMGC_NO_OVERFLOW_DELETE=1: through the record's page object), and JSON.stringify writes the keys in the order Object.keys
// lists them, array indices first (SCRIPTC_WASMGC_NO_JSON_KEY_ORDER=1: in insertion order).
const page: any = globalThis, js = (text: string): any => page.eval(text);
const counts: { [key: string]: number } = { a: 1, b: 2, 3: 3 };
const o: any = counts, key = ["b"].join("");
delete o.a;
console.log(Object.keys(counts).join(), "a" in o, o.a, counts["a"], Object.keys(o).join(), JSON.stringify(o), Object.hasOwn(o, "a"));
o.a = 5;
delete o[key];
delete o.none;
console.log(Object.keys(o).join(), counts["a"], JSON.stringify(counts), Object.entries(counts).join("|"));
let walked = "";
for (const k in counts) walked += `${k}=${counts[k]} `;
console.log(walked, Object.values(o).join(), JSON.stringify({ ...counts }));

/* Beside declared fields. */
interface Row { id: number; [column: string]: number }
const row: Row = { id: 1, k: 2, l: 3 }, untyped: any = row;
delete untyped.k;
console.log(Object.keys(row).join(), untyped.k, row["k"], "k" in untyped, JSON.stringify(row));

/* A key the page takes away, and a declared one: from then on the page object answers. */
page.__rows = { row, counts };
console.log(js("(() => { delete __rows.row.l; delete __rows.counts.a; return Object.keys(__rows.row).join() + ' ' + JSON.stringify(__rows.counts); })()"));
console.log(Object.keys(row).join(), row["l"], untyped.l, Object.keys(counts).join(), counts["a"], "a" in o);
row["m"] = 6;
delete untyped.id;
console.log(Object.keys(untyped).join(), untyped.id, row["m"], js("JSON.stringify(__rows.row)"));

/* Array indices before every other key, ascending; the rest as they came. */
const byId: { [id: string]: { [n: string]: string } } = { x: { q: "1", 5: "2" }, 10: { 3: "a", 2: "b" }, 1: {} };
console.log(JSON.stringify(byId), Object.keys(byId).join());
console.log(JSON.stringify(byId, null, 2));
byId["7"] = { "01": "not an index", "4294967295": "nor this", "4294967294": "the last index", 0: "zero", "-1": "no" };
console.log(JSON.stringify(byId), Object.keys(byId["7"]!).join());
const many: Record<string, number> = {};
for (let i = 40; i > 0; i -= 3) many[i % 2 ? `k${i}` : `${i}`] = i;
console.log(JSON.stringify(many));
const listed: { ids: Record<string, boolean>; none: Record<string, number> } = { ids: { 9: true, a: false, 8: true }, none: {} };
console.log(JSON.stringify(listed), JSON.stringify([many["40"], listed.none]));
const mixed: { [k: string]: number | undefined } = { 2: undefined, 1: 1, z: undefined, y: 2 };
console.log(JSON.stringify(mixed));
export {};
