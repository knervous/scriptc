// @native-only: the engine model has no typed views of records; untyped code reads its facade
// A field of a record or a class instance read by the page or by untyped code: the shared readers answer it as a plain number or string where it
// is one, and a box is made only for a reader that needs it (SCRIPTC_WASMGC_NO_RAW_FIELD_READS=1 boxes every read again). Whatever the
// field holds it in, the value read is the one JavaScript reads: its type, its bits, and undefined, null, "" and 0 told apart.
const page: any = globalThis;
const js = (text: string): any => page.eval(text);

type Mode = "idle" | "walk" | "run";
interface Rec {
  num: number; int: number; text: string; flag: boolean; mode: Mode;
  maybeNum?: number; numOrNull: number | null; three: number | null | undefined; maybeFlag?: boolean; maybeText?: string; textOrNull: string | null;
  mixed: number | string; either: string | number | boolean | null; anything: any; inner: { z: number; name: string }; list: number[]; run: (n: number) => number;
}
class Thing {
  num = 0.5; int = 7; text = "t"; flag = true; mode: Mode = "idle";
  maybeNum?: number; numOrNull: number | null = null; three: number | null | undefined = undefined; maybeFlag?: boolean; maybeText?: string; textOrNull: string | null = null;
  mixed: number | string = 1; either: string | number | boolean | null = null; anything: any = undefined; inner = { z: 1.5, name: "in" }; list = [1, 2]; run = (n: number): number => n + 0.5;
}
class Sub extends Thing { extra = 2.5; label = "sub"; }
const rec = (): Rec => ({ num: 1.5, int: 3, text: "r", flag: false, mode: "walk", numOrNull: 4.5, three: null, textOrNull: "tn", mixed: "m", either: true, anything: 9.5, inner: { z: 2.5, name: "ri" }, list: [3], run: (n) => n * 2 });

/* One line per field: how the page and untyped code see it. */
const names = ["num", "int", "text", "flag", "mode", "maybeNum", "numOrNull", "three", "maybeFlag", "maybeText", "textOrNull", "mixed", "either", "anything"];
const show = (v: any): string => v === undefined ? "undefined" : v === null ? "null" : typeof v === "string" ? `"${v}"` : typeof v === "number" ? (Object.is(v, -0) ? "-0" : `${v}`) : typeof v === "boolean" ? `${v}!` : `${typeof v}?`;
page.__show = show;
const pageLine = js("(o, names) => names.map((k) => k + '=' + (o[k] === undefined ? 'undefined' : o[k] === null ? 'null' : typeof o[k] === 'string' ? JSON.stringify(o[k]) : typeof o[k] === 'number' ? (Object.is(o[k], -0) ? '-0' : String(o[k])) : typeof o[k] === 'boolean' ? o[k] + '!' : typeof o[k] + '?')).join(' ')");
const ownLine = (o: any): string => names.map((k) => `${k}=${show(o[k])}`).join(" ");
const both = (label: string, o: any): void => {
  const seen = String(pageLine(o, names)), own = ownLine(o);
  console.log(label, own);
  console.log(label, "page the same:", seen === own, seen === own ? "" : seen);
};

const r = rec(), t = new Thing(), s = new Sub();
both("record", r);
both("instance", t);
both("subclass", s);
/* Every field with its other values. */
for (const o of [r, t, s] as (Rec | Thing)[]) {
  o.num = -0; o.int = 2147483648; o.text = ""; o.flag = !o.flag; o.mode = "run";
  o.maybeNum = 0; o.numOrNull = null; o.three = 6.25; o.maybeFlag = false; o.maybeText = ""; o.textOrNull = null; o.mixed = 0; o.either = "e"; o.anything = "any";
}
both("record 2", r);
both("instance 2", t);
for (const o of [r, t, s] as (Rec | Thing)[]) {
  o.num = NaN; o.int = -1; o.text = "longer"; o.maybeNum = NaN; o.numOrNull = 0; o.three = undefined; o.maybeFlag = true; o.maybeText = "mt"; o.textOrNull = ""; o.mixed = -0; o.either = 0; o.anything = null;
}
both("record 3", r);
both("subclass 3", s);
for (const o of [r, t, s] as (Rec | Thing)[]) { o.num = 1e300; o.maybeNum = undefined; o.three = null; o.maybeFlag = undefined; o.maybeText = undefined; o.either = false; o.anything = undefined; }
both("record 4", r);
both("subclass 4", s);

/* Constant keys, in and own keys over the fields that may be unset. */
const objs: any[] = [r, t, s];
for (const o of objs) console.log(show(o.num), show(o.text), show(o.maybeNum), show(o.maybeText), show(o.numOrNull), show(o.mode), show(o.inner.z), show(o.inner.name), show(o.list[0]), show(o.run(1.25)));
const ra: any = r;
r.anything = 0; r.maybeNum = 2.5; r.maybeText = "set";

/* Own keys, in, copies: a field that may be unset is a key while it is set. */
interface Small { a: number; b?: number; c: string | null; d?: string; e?: boolean; mode: Mode }
const none: Small = { a: 0.5, c: null, mode: "run" }, some: Small = { a: 1.5, b: 0, c: "", d: "", e: false, mode: "idle" };
for (const o of [none, some] as any[]) {
  console.log(Object.keys(o).join(), ["a", "b", "c", "d", "e", "mode", "zz"].map((k) => `${k in o}/${Object.hasOwn(o, k)}`).join(" "));
  console.log(JSON.stringify(o), JSON.stringify({ ...o }), JSON.stringify(Object.assign({ z: 1 }, o)), Object.entries(o).map((e) => `${e[0]}:${show(e[1])}`).join(" "));
  let kinds = "";
  for (const k in o) kinds += `${k}:${typeof o[k]} `;
  console.log(kinds, Object.values(o).map(show).join());
}
page.__small = [none, some];
console.log(js("__small.map((o) => Object.keys(o).join('+') + ' ' + JSON.stringify(o) + ' ' + ('b' in o) + ' ' + JSON.stringify({ ...o })).join(' | ')"));

/* The page's reads of nested values and of a subclass's own fields; writes read back by both sides. */
page.__r = r; page.__s = s;
console.log(js("[__r.inner.z, __r.inner.name, __r.list[0], __r.run(3), __s.extra, __s.label, __s.inner.z, __s.run(1)].join()"));
console.log(js("(() => { __r.num = 0.1; __r.text = 'from page'; __r.mode = 'idle'; __r.maybeNum = undefined; __r.numOrNull = 8; __s.extra = -0; __s.label = ''; return [__r.num, __r.text, __r.mode, __r.maybeNum, __r.numOrNull, Object.is(__s.extra, -0), __s.label.length].join(); })()"));
console.log(show(ra.num), show(ra.text), show(ra.mode), show(ra.maybeNum), show(ra.numOrNull), Object.is(s.extra, -0), s.label.length, r.mode === "idle");

/* The same names by a literal's atom: a mode read from untyped code equals the literal, and switches on it. */
const modeOf = (o: any): number => { switch (o.mode) { case "idle": return 1; case "walk": return 2; case "run": return 3; default: return 0; } };
console.log(objs.map(modeOf).join(), objs.map((o) => o.mode === "run").join(), objs.map((o) => `${o.mode}!`.length).join());

/* A record the page has reshaped answers from its page object. */
js("Object.defineProperty(__r, 'num', { get() { return this.text.length; }, configurable: true, enumerable: true })");
r.text = "12345";
console.log(show(ra.num), show(ra.text), r.num, show(ra.maybeNum), js("__r.num"));
export {};
