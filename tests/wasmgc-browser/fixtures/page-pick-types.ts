// @native-only: the fake DOM objects reach typed code as page values only under native dyn
// Pick and Omit over page types (a UI renderer's viewport and mutations: `canvas: Pick<HTMLElement, "clientLeft" |
// "clientTop">`, `matrix: Pick<DOMMatrixReadOnly, "a" | "b" | "c" | "d"> & Partial<Pick<DOMMatrixReadOnly, "is2D">>`):
// the page's objects, their kept members read on them. Same output as Node.
import { makeElement } from "./page-interface-extends-dom-helper.js";
const h: any = globalThis;
const dom = h.auditDom();
function contentOrigin(canvas: Pick<HTMLElement, "id" | "tagName">, style: Omit<CSSStyleDeclaration, "length">): string {
  return `${canvas.id}:${style.display}`;
}
function linear(matrix: Pick<DOMMatrixReadOnly, "a" | "b" | "c" | "d"> & Partial<Pick<DOMMatrixReadOnly, "is2D">>): number {
  return matrix.a * matrix.d - matrix.b * matrix.c + (matrix.is2D === false ? 100 : 0);
}
const el: any = makeElement(dom.doc, "probe");
el.id = "canvas-1";
const style: any = { display: "block" };
console.log(contentOrigin(el, style));
const flat: any = { a: 2, b: 0, c: 0, d: 3, is2D: true }, tilted: any = { a: 1, b: 1, c: 0, d: 1, is2D: false };
console.log(linear(flat), linear(tilted));
