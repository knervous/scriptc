// @native-only: page objects reach typed code under native dyn
// @options: {"interfaceClassArms": true}
// A page method's record result whose type also receives a wider record elsewhere (a UI renderer: the canvas's
// `getElementImageDefaultSize(el)` answers `{ width, height }`, while a `{ width, height, dpr }` size flows into the same
// structural type, so the type holds both layouts): a page object without `dpr` is the narrow layout, one with it the
// wide one. Same output as Node.
import { makeCanvas, makeElement } from "./page-interface-extends-dom-helper.js";
interface Size { width: number; height: number }
interface Sized { getElementImageDefaultSize(element: Element): Size }
const h: any = globalThis;
const dom = h.auditDom();
function area(size: Size): number { return size.width * size.height; }
const frame = { width: 4, height: 5, dpr: 2 };
const sizes: Size[] = [frame, { width: 1, height: 1 }];
const canvas = makeCanvas(dom.doc, () => {}) as unknown as Sized;
const el: Element = makeElement(dom.doc, "probe");
const actual = canvas.getElementImageDefaultSize(el);
console.log(actual.width, actual.height, area(actual), sizes.map(area).join(","));
