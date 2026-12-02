// An interface extending a DOM interface with members the lib does not declare (a UI renderer's `DrawableCanvas extends
// HTMLCanvasElement`, the experimental HTML-in-Canvas API: requestPaint, getElementImageDefaultSize,
// clearElementGeometry, getElementTransform): its values are page objects like the base's, the extra members are read
// and called on the page object, and lib members still work. Held in a `T | undefined` binding behind an accessor
// function, as the renderer's `nativeHost()` does. Same output as Node.
interface DrawableCanvas extends HTMLCanvasElement {
  content: string;
  getElementImageDefaultSize(element: Element): { width: number; height: number };
  requestPaint(): void;
  clearElementGeometry(element: Element): void;
  getElementTransform(element: Element): { isIdentity: boolean; toFloat64Array(): Float64Array };
}
import { makeCanvas, makeElement } from "./page-interface-extends-dom-helper.js";
const h: any = globalThis;
const dom = h.auditDom();
let drawable: DrawableCanvas | undefined;
function nativeHost(): DrawableCanvas {
  if (!drawable) throw new Error("Native canvas has not painted yet");
  return drawable;
}
function hitRoot(host: DrawableCanvas): string {
  return host.content + ":" + (host as unknown as { label: string }).label;
}
function isDrawable(canvas: HTMLElement): canvas is DrawableCanvas {
  return typeof (canvas as Partial<DrawableCanvas>).requestPaint === "function";
}
const el: HTMLElement = makeElement(dom.doc, "probe");
const raw = makeCanvas(dom.doc, (line: string) => console.log(line));
try { nativeHost(); } catch (e) { console.log((e as Error).message); }
const canvas: HTMLElement = raw;
if (isDrawable(canvas)) drawable = canvas;
nativeHost().requestPaint();
nativeHost().requestPaint();
const size = nativeHost().getElementImageDefaultSize(el);
nativeHost().clearElementGeometry(el);
console.log(raw.paints(), size.width, size.height, nativeHost().getElementTransform(el).isIdentity, Array.from(nativeHost().getElementTransform(el).toFloat64Array()).join(","));
console.log(hitRoot(nativeHost()), nativeHost().content.length);
