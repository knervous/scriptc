// @native-only: the engine model freezes no value another name may hold
// A typed record that compiled code froze, sealed or made non-extensible refuses what a plain object of that level refuses, with
// JavaScript's words, wherever the write comes from: untyped code, or the page once its object stands for the record
// (SCRIPTC_WASMGC_NO_ADOPT_LEVEL=1: that object starts out extensible). An untyped object's refusals say what was refused
// (SCRIPTC_WASMGC_NO_WRITE_REFUSALS=1: always "read only").
interface Point { x: number; name: string }
const page: any = globalThis, js = (text: string): any => page.eval(text);
const attempt = (run: () => unknown): string => { try { return `done ${String(run())}`; } catch (e) { return `${(e as Error).name}: ${(e as Error).message}`; } };
const point = (): Point => ({ x: 1, name: "n" });
const frozen: Point = Object.freeze(point()), sealed: Point = Object.seal(point()), closed: Point = Object.preventExtensions(point()), open = point();
const probe = (label: string, record: Point, o: any): void => {
  console.log(label, attempt(() => { o.y = 2; return o.y; }), "|", attempt(() => { o["z" + 1] = 2; return o.z1; }), "|", attempt(() => { o.x = 5; return o.x; }));
  console.log(label, Object.keys(o).join(), record.x, Object.isFrozen(record), Object.isSealed(o), Object.isExtensible(o));
};
probe("frozen", frozen, frozen);
probe("sealed", sealed, sealed);
probe("closed", closed, closed);
probe("open", open, open);

/* Untyped objects: a new key, an existing one, a getter alone, a read-only property. */
const plain: any = Object.freeze({ x: 1 }), shut: any = Object.preventExtensions({ x: 1 });
console.log(attempt(() => { plain.x = 2; return 0; }), "|", attempt(() => { plain.y = 2; return 0; }), "|", attempt(() => { shut.y = 1; return 0; }), "|", attempt(() => { shut.x = 3; return shut.x; }));
const half: any = { get size() { return 4; }, free: 1 };
const sizeKey = ["si", "ze"].join("");
console.log(attempt(() => { half.size = 1; return 0; }), "|", attempt(() => { half[sizeKey] = 1; return 0; }), "|", attempt(() => { half.free = 2; return half.free; }), half.size);

/* The page's side: strict page code is refused, and a record the page's object stands for keeps its level. */
page.__points = { frozen, sealed };
const pageTry = js("(run) => { try { return 'done ' + run(); } catch (e) { return e.name; } }");
page.__try = pageTry;
console.log(js("(() => { 'use strict'; const { frozen, sealed } = __points; return [__try(() => { frozen.more = 1; return frozen.more; }), __try(() => { sealed.more = 1; return 1; }), __try(() => { sealed.x = 9; return sealed.x; }), Object.keys(frozen).join(), Object.keys(sealed).join()].join(' '); })()"));
console.log(Object.keys(frozen).join(), sealed.x, attempt(() => { (sealed as any).again = 1; return 1; }), attempt(() => { (frozen as any).x = 4; return 1; }), frozen.x);
export {};
