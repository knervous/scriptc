// @native-any-only: a declared type is checked where an untyped value enters it
// @profile: a cast from an untyped value to a record type checks the value; JavaScript keeps whatever it is
// @expect: TypeError: expected object at $, got string
// @expect: TypeError: expected object at $, got number
// @expect: TypeError: expected number at $.x, got undefined
// @expect: TypeError: expected number at $.y, got string
// @expect: TypeError: expected string at $.inner.name, got number
// @expect: TypeError: expected number at $.list[1].y, got string
// @expect: TypeError: expected string at $.n, got number
// @expect: fits 1
// A value that does not fit a record type: what was expected, the path of the field and what was there, from the checks that
// record types share (SCRIPTC_WASMGC_NO_SHARED_RECORD_CHECKS=1: each type's own).
interface Point { x: number; y: number }
interface Deep { inner: { name: string }; list: Point[] }
interface Dict { kind: string; [key: string]: string }
const attempt = (run: () => unknown): void => { try { console.log("fits", run()); } catch (e) { console.log(`${(e as Error).name}: ${(e as Error).message}`); } };
const point = (text: string): Point => JSON.parse(text) as any as Point;
const deep = (text: string): Deep => JSON.parse(text) as any as Deep;
const dict = (text: string): Dict => JSON.parse(text) as any as Dict;
attempt(() => point('"text"').x);
attempt(() => point("5").x);
attempt(() => point('{"y":1}').x);
attempt(() => point('{"x":1,"y":"2"}').x);
attempt(() => deep('{"inner":{"name":5},"list":[]}').inner.name);
attempt(() => deep('{"inner":{"name":"n"},"list":[{"x":1,"y":2},{"x":1,"y":"2"}]}').list.length);
attempt(() => dict('{"kind":"k","n":5}').kind);
attempt(() => point('{"z":0,"y":2,"x":1}').x);
export {};
