// @native-any-only: the plain native lane has no Object.defineProperty and no getter that reads `this` on an untyped object
// `{ ...x }` and `const { a, ...rest } = x` of an untyped value copy its own enumerable properties inside the module: records with optional, indexed
// and later fields, objects the page has seen, frozen ones, symbol keys, `__proto__` as a key. The page copies where a getter runs, a record is
// its own object, or a symbol key sits on a record's page object (SCRIPTC_WASMGC_NO_OWN_COPY=1, SCRIPTC_NO_NATIVE_ANY_REST=1).
interface Item { id: number; name: string; note?: string; at?: number | null } interface Bag { size: number; [key: string]: number }
class Unit { hp = 3; name = "u"; get twice(): number { return this.hp * 2; } hit(): void { this.hp--; } }
const show = (o: any): string => `{${Object.keys(o).map((k) => `${k}:${typeof o[k] === "object" && o[k] !== null ? "object" : String(o[k])}`).join()}}`;
const own = (label: string, x: any): void => {
  const copy = { ...x }, more = { id: "first", ...x, last: 1 }, { id, name = "none", ...rest } = x;
  console.log(label, show(copy), show(more), String(id), String(name), show(rest), copy === x, Object.getPrototypeOf(copy) === Object.prototype);
};
const page: any = globalThis;
const plain: Item = { id: 1, name: "a" }, full: Item = { id: 2, name: "b", note: "n", at: null }, bag: Bag = { size: 2, "10": 1, b: 4, "2": 3 }, list: Item[] = [plain, full], dict: Record<string, Item> = { x: plain, "1": full };
own("record", plain); own("full", full); own("bag", bag); own("dictionary", dict); own("untyped", JSON.parse('{"name":"j","5":1,"id":7,"3":2}')); own("instance", new Unit()); own("list", list); own("typed map", new Map([["k", 1]]));

/* A copy is its own object, and holds what the source held: the same nested object. */
const copied: any = { ...(plain as any) }; copied.name = "changed"; copied.extra = true; plain.id = 11;
console.log(show(copied), show(plain), ({ ...(dict as any) }).x === plain, { ...(full as any) }.at === null, "note" in { ...(plain as any) });
for (const v of [null, undefined, 5, true, "ab", 3n, Symbol("s"), () => 1] as any[]) console.log(show({ k: 0, ...v }));

/* Attributes, getters, a key named __proto__. */
const frozen: any = Object.freeze({ id: 1, tag: "f" }), thawed: any = { ...frozen }; thawed.id = 2; console.log(show(thawed), Object.isFrozen(thawed), Object.isFrozen(frozen));
const sealed: any = Object.freeze({ id: 1, name: "typed" } satisfies Item as Item), loose: any = { ...sealed }; loose.id = 5; loose.more = 1; console.log(show(loose));
let calls = 0; const live: any = { id: 1, get now() { calls++; return this.id * 10; }, tail: 2 }, still: any = { ...live }, { tail, ...stillMore } = live; live.id = 5;
console.log(show(still), show(stillMore), String(tail), calls, Object.getOwnPropertyDescriptor(still, "now")!.writable);
const proto: any = JSON.parse('{"__proto__":{"inherited":1},"a":2}'), protoCopy: any = { ...proto }, { a: taken, ...protoRest } = proto; console.log(Object.keys(protoCopy).join(), protoCopy.inherited === undefined, Object.keys(protoRest).join(), String(taken));
const hidden: any = { id: 1 }; Object.defineProperty(hidden, "secret", { value: 2, enumerable: false }); console.log(show({ ...hidden }), "secret" in { ...hidden });

/* Keys known only at run time, a number, and one the source lacks. */
const key: any = "name", { [key]: byKey, 5: five, missing, ...others } = JSON.parse('{"name":"j","5":1,"id":7,"3":2}'); console.log(String(byKey), String(five), String(missing), show(others));
const nested: any = { inner: { p: 1, q: 2 }, z: 3 }, { inner: { p, ...innerRest }, ...outer } = nested; console.log(String(p), show(innerRest), show(outer));
const parts = ({ id, ...rest }: any): string => `${id}/${show(rest)}`; console.log(parts(plain), [full, plain].map((x: any) => parts(x)).join(" "));
for (const missingOne of [null, undefined] as any[]) try { const { id, ...rest } = missingOne; console.log(id, rest); } catch (e) { console.log((e as Error).message); }

/* Objects and records the page has seen, changed, or added a symbol to. */
const seen: any = { id: 1, name: "s" }, crossed: Item = { id: 3, name: "c" }, taken3: Item = { id: 4, name: "t" }; page.__o = [seen, crossed, taken3];
page.eval("__o[0].added = 'page'; __o[1].name = 'page'; __o[2].added = 'page'; delete __o[2].name");
own("seen", seen); own("crossed", crossed); own("reshaped", taken3);
const mark = Symbol("mark"); page.__mark = mark; page.eval("__o[0][__mark] = 'on object'");
const marked: any = { ...seen }, { id: gone, ...markedRest } = seen; console.log(marked[mark], markedRest[mark], Object.getOwnPropertySymbols(marked).length, String(gone));
page.eval("__o[1][__mark] = 'on record'");
const markedRecord: any = { ...(crossed as any) }, { id: gone2, ...recordRest } = crossed as any; console.log(markedRecord[mark], recordRest[mark], show(markedRecord), Object.getOwnPropertySymbols(recordRest).length, String(gone2));
own("record after a symbol", plain);
const tagged: any = { a: 1 }; Object.defineProperty(tagged, mark, { value: 6, enumerable: true, writable: true, configurable: true }); const quiet: any = { a: 1 }; Object.defineProperty(quiet, mark, { value: 7, enumerable: false });
for (const o of [tagged, quiet, { a: 1, [mark]: 8 } as any]) { const c: any = { ...o }, { a, ...r } = o; console.log(a, [o, c, r].map((x: any) => `${Object.getOwnPropertySymbols(x).length}${Reflect.ownKeys(x).length}${x[mark]}`).join(" ")); }

/* A copy handed to the page, and a page object copied here. */
page.__copy = { ...(full as any), extra: [1] }; console.log(page.eval("JSON.stringify(__copy) + (__copy.at === null)"));
own("page object", page.eval("({ name: 'p', id: 9, 7: 'x' })")); console.log(show({ ...page.eval("[1, 2]") }));
export {};
