// Tables of rows checked with `satisfies`, joined and read as a list of their interface. A row that lacks fields which other
// rows always have is copied into the interface's own record, not into the layout of those rows.
// @options: {"interfaceClassArms": true}
interface Bonus { readonly a?: number; readonly b?: number; readonly c?: number }
interface Row { readonly key: string; readonly power?: number; readonly bonus?: Bonus }
interface Tuned extends Row { readonly tune?: number }
const first = { x: { key: "x", power: 1, bonus: { a: 1, b: 2 } } } as const satisfies Readonly<Record<string, Row>>;
const second = { y: { key: "y", power: 2, bonus: { b: 1, a: 2 } }, z: { key: "z", tune: 3, bonus: { c: 1 } } } as const satisfies Readonly<Record<string, Tuned>>;
const all = { ...first, ...second } as const;
const rows: readonly Row[] = Object.values(all);
for (const row of rows) console.log(row.key, row.power, row.bonus?.a, row.bonus?.b, row.bonus?.c);
