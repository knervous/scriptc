// LUI's DOM, on the page's own nodes: every DOM operation the patcher (vdom.ts) and programs (program.ts) make goes
// through these functions. This is the default `#dom`; `dom-stream.ts` is the same surface over a batched DOM bridge
// (packages/dom-stream), chosen with the `dom-stream` import condition.

export type LNode = Node;
export type LElement = Element;
export type LText = Text;

const SVG_NS = 'http://www.w3.org/2000/svg';
/**
 * The page's globals, read once, on first use: each read of a global from compiled code is a host call, and a page with
 * no DOM, such as static rendering under Node, never reads them. They are kept in one compiled object, so asking whether
 * they were read is a null test in compiled code (a `??=` on a page value asks the page whether it is nullish).
 */
class PageGlobals {
  readonly document: Document = document;
  readonly svgElement: typeof SVGElement = SVGElement;
}
let globals: PageGlobals | null = null;
function pageGlobals(): PageGlobals {
  let g = globals;
  if (g === null) {
    g = new PageGlobals();
    globals = g;
  }
  return g;
}
const page = (): Document => pageGlobals().document;

export function createElement(tag: string, svg: boolean): LElement {
  return svg ? page().createElementNS(SVG_NS, tag) : page().createElement(tag);
}
export function createText(text: string): LText {
  return page().createTextNode(text);
}
/** A box-less container for a portal's children, appended to `into` (null: the document's body). */
export function createPortalContainer(into: LElement | null): LElement {
  const target = into ?? page().body;
  const container = target.ownerDocument.createElement('div');
  container.setAttribute('style', 'display: contents');
  target.appendChild(container);
  return container;
}

export function setAttribute(e: LElement, name: string, value: string): void {
  e.setAttribute(name, value);
}
export function removeAttribute(e: LElement, name: string): void {
  e.removeAttribute(name);
}
/** class = value: the attribute, which is an HTML element's className and an SVG element's class alike (no type test). */
export function setClass(e: LElement, value: string): void {
  e.setAttribute('class', value);
}
export function setText(t: LText, text: string): void {
  t.nodeValue = text;
}

/** Whether children made under `parent` are SVG elements (inside an <svg>, outside a <foreignObject>). */
export function inSvg(parent: LNode | null): boolean {
  return parent instanceof pageGlobals().svgElement && parent.tagName !== 'foreignObject';
}

/** A text node holding `text` (not empty), appended to `parent`, which has no children yet. */
export function appendText(parent: LElement, text: string): LText {
  const t = page().createTextNode(text);
  parent.appendChild(t);
  return t;
}
export function appendChild(parent: LNode, child: LNode): void {
  parent.appendChild(child);
}
export function insertBefore(parent: LNode, child: LNode, before: LNode | null): void {
  parent.insertBefore(child, before);
}
export function removeChild(parent: LNode, child: LNode): void {
  parent.removeChild(child);
}
export function replaceChild(parent: LNode, child: LNode, old: LNode): void {
  parent.replaceChild(child, old);
}
/** Every child of `parent` leaves at once (then each is passed to `cleared`). */
export function clearChildren(parent: LNode): void {
  parent.textContent = '';
}
/** A child clearChildren removed: nothing to do with a page node. */
export function cleared(_child: LNode): void {}
// Templates (templates.ts): HTML the page parses once, and clones of it.

/** A template's element: parsed in a template element (which parses any element in context), then imported into the
 * page's document once, so its clones are the page's nodes from the start, as created ones are. */
export type LTemplate = Element;

/** `html` parsed once as a template, or null unless it is one element. */
export function makeTemplate(html: string): LTemplate | null {
  const t = page().createElement('template') as HTMLTemplateElement;
  t.innerHTML = html;
  const first = t.content.firstElementChild;
  if (first === null || t.content.childNodes.length !== 1) return null;
  return page().importNode(first, true);
}

/** A clone of `t`. */
export function cloneTemplate(t: LTemplate): LElement {
  return t.cloneNode(true) as Element;
}

/**
 * Whether `t` holds exactly the nodes listed, in document order: node type (1 or 3), child count, local name (an
 * element's) and text (a text node's). Asked once per template.
 */
export function templateMatches(t: LTemplate, types: readonly number[], counts: readonly number[], names: readonly string[], texts: readonly string[]): boolean {
  let i = 0;
  let node: Node | null = t;
  while (node !== null) {
    if (i >= types.length) return false;
    const type = node.nodeType;
    if (type !== types[i] || node.childNodes.length !== counts[i]) return false;
    if (type === 1) {
      const el = node as Element;
      if (el.localName !== names[i] || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return false;
    } else if (node.nodeValue !== texts[i]) {
      return false;
    }
    i++;
    // The next node in document order, within `t`.
    let next: Node | null = node.firstChild;
    while (next === null && node !== null && node !== t) {
      next = node.nextSibling;
      if (next === null) node = node.parentNode;
    }
    node = next;
  }
  return i === types.length;
}

/** `n` out of the tree (a portal's container). */
export function removeNode(n: LElement): void {
  n.remove();
}
export function parentOf(n: LNode): LNode | null {
  return n.parentNode;
}
export function firstChildOf(n: LNode): LNode | null {
  return n.firstChild;
}
export function nextSiblingOf(n: LNode): LNode | null {
  return n.nextSibling;
}
export function isConnected(e: LElement): boolean {
  return e.isConnected;
}
/** Whether a removal let the element go (its nodes are no longer the module's to operate on): never, for the page's own
 * nodes. (The DOM stream releases a removed subtree's nodes at once.) */
export function isReleased(_e: LElement): boolean {
  return false;
}
export function contains(outer: LElement, inner: LElement): boolean {
  return outer.contains(inner);
}

export function listen(e: LElement, type: string, fn: (event: Event) => void, capture: boolean): void {
  e.addEventListener(type, fn, capture);
}
export function unlisten(e: LElement, type: string, fn: (event: Event) => void, capture: boolean): void {
  e.removeEventListener(type, fn, capture);
}
/** An error event on `e` (a URL resolution that failed, as a load that failed would). */
export function dispatchError(e: LElement): void {
  e.dispatchEvent(new Event('error'));
}

// Form fields: their live value and checked state are properties; the attributes only seed them.

/** What kind of form field `e` is: an input, a textarea or select (a value and no checked state), or none. */
export const FIELD_NONE = 0, FIELD_INPUT = 1, FIELD_TEXT = 2, FIELD_SELECT = 3;
export function fieldKind(e: LElement): number {
  return e instanceof HTMLInputElement ? FIELD_INPUT : e instanceof HTMLTextAreaElement ? FIELD_TEXT : e instanceof HTMLSelectElement ? FIELD_SELECT : FIELD_NONE;
}
export function fieldValue(e: LElement): string {
  return (e as HTMLInputElement).value;
}
export function setFieldValue(e: LElement, value: string): void {
  (e as HTMLInputElement).value = value;
}
export function fieldChecked(e: LElement): boolean {
  return (e as HTMLInputElement).checked;
}
export function setFieldChecked(e: LElement, checked: boolean): void {
  (e as HTMLInputElement).checked = checked;
}
export function setDefaultChecked(e: LElement, checked: boolean): void {
  (e as HTMLInputElement).defaultChecked = checked;
}

/** The end of an outermost commit: the page already has every change. */
export function committed(): void {}

/** The page element a program mounts into, as LUI's element (itself, here). */
export function mountPoint(e: Element): LElement {
  return e;
}
