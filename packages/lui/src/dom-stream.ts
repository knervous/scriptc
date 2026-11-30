// LUI's DOM over the DOM stream (packages/dom-stream): the `#dom` of a WasmGC build that sets the `dom-stream` import
// condition. Nodes are the bridge's compiled nodes; every change is a command the page replays at the next flush, and
// reads of structure are fields of the compiled-side mirror, answered with no call.
//
// The flush point: LUI changes the DOM only inside a commit (vdom.ts `commit`), so the stream is flushed when the
// outermost commit ends, before its onMount hooks and after-commit steps run, and again after them if they ran. A
// handled DOM event flushes its programs' patches before it returns (onAfterEvent), so the page is exact by then too.
//
// A node LUI removes (removeChild, a replaced child) is released from both node tables: LUI never inserts a removed node
// again (its vnode is gone with it).
import {
  type DomDocument, type DomElement, type DomNode, type DomTemplate, type DomText, ELEMENT_NODE, HTML_NAMESPACE, TEXT_NODE,
  cloneTemplate as cloneDomTemplate, delegate, delegatedType, domTemplate, nodeAbove, setHandler, LISTEN_CAPTURE, adoptNode, flushDom, listen as listenOnPage,
  page, releaseTree, unlisten as unlistenOnPage,
} from './stream/dom-stream/src/dom';

export type LNode = DomNode;
export type LElement = DomNode;
export type LText = DomNode;

const SVG_NS = 'http://www.w3.org/2000/svg';

let pageDocument: DomDocument | null = null;
function doc(): DomDocument {
  let d = pageDocument;
  if (d === null) {
    d = adoptNode(globalThis.document) as DomDocument;
    pageDocument = d;
  }
  return d;
}

export function createElement(tag: string, svg: boolean): LElement {
  return svg ? doc().createElementNS(SVG_NS, tag) : doc().createElement(tag);
}
export function createText(text: string): LText {
  return doc().createTextNode(text);
}
/** Portal containers in another window's document: delegated events there are listened to at the container. */
const foreignContainers: DomNode[] = [];

export function createPortalContainer(into: LElement | null): LElement {
  const target = into ?? adoptNode(globalThis.document.body);
  const container = doc().createElement('div');
  if (into !== null && page(into).ownerDocument !== globalThis.document) {
    foreignContainers.push(container);
    for (let t = 0; t < atDocument.length; t++) if (atDocument[t] === true) delegateAt(container, delegatedTypeName(t), t);
  }
  container.setAttribute('style', 'display: contents');
  target.appendChild(container);
  return container;
}

export function setAttribute(e: LElement, name: string, value: string): void {
  (e as DomElement).setAttribute(name, value);
}
export function removeAttribute(e: LElement, name: string): void {
  (e as DomElement).removeAttribute(name);
}
export function setClass(e: LElement, value: string): void {
  const el = e as DomElement;
  if (el.namespaceURI === SVG_NS) el.setAttribute('class', value);
  else el.setPropString('className', value);
}
export function setText(t: LText, text: string): void {
  (t as DomText).setNodeValue(text);
}

export function inSvg(parent: LNode | null): boolean {
  if (parent === null || parent.nodeType !== ELEMENT_NODE) return false;
  const el = parent as DomElement;
  return el.namespaceURI === SVG_NS && el.localName !== 'foreignObject';
}

/** A text node holding `text` (not empty), appended to `parent`, which has no children yet: one command. */
export function appendText(parent: LElement, text: string): LText {
  return parent.setTextChild(text)!;
}
export function appendChild(parent: LNode, child: LNode): void {
  parent.appendChild(child);
}
export function insertBefore(parent: LNode, child: LNode, before: LNode | null): void {
  parent.insertBefore(child, before);
}
export function removeChild(parent: LNode, child: LNode): void {
  parent.removeChild(child);
  releaseTree(child);
}
export function replaceChild(parent: LNode, child: LNode, old: LNode): void {
  parent.insertBefore(child, old);
  parent.removeChild(old);
  releaseTree(old);
}
/** Every child of `parent` leaves at once (then each is passed to `cleared`). */
export function clearChildren(parent: LNode): void {
  parent.setTextContent('');
}
/** A child clearChildren removed is released, as a removed child is. */
export function cleared(child: LNode): void {
  releaseTree(child);
}
// Templates (templates.ts): the page parses a template once and answers its shape; a clone is one command, and its
// nodes are made here from the shape, already linked.
export type LTemplate = DomTemplate;

/** `html` parsed once as a template, or null unless it is one element. */
export function makeTemplate(html: string): LTemplate | null {
  const t = domTemplate(html);
  return t.count > 0 && t.types[0] === ELEMENT_NODE ? t : null;
}

export function cloneTemplate(t: LTemplate): LElement {
  return cloneDomTemplate(t, doc());
}

/** Whether `t` holds exactly the nodes listed (the shape the page answered). */
export function templateMatches(t: LTemplate, types: readonly number[], counts: readonly number[], names: readonly string[], texts: readonly string[]): boolean {
  if (t.count !== types.length) return false;
  for (let i = 0; i < t.count; i++) {
    const type = t.types[i]!;
    if (type !== types[i] || t.childCounts[i] !== counts[i]) return false;
    if (type === ELEMENT_NODE) {
      if (t.localNames[i] !== names[i] || t.namespaces[i] !== HTML_NAMESPACE) return false;
    } else if (type !== TEXT_NODE || t.texts[i] !== texts[i]) {
      return false;
    }
  }
  return true;
}

export function removeNode(n: LElement): void {
  n.remove();
  releaseTree(n);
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
/** In the document: under a node adopted from the page (a mount point, which is in it), as far as this side knows. */
export function isConnected(e: LElement): boolean {
  let n: DomNode | null = e;
  while (n.parentNode !== null) n = n.parentNode;
  return n.pageNode !== null;
}
/** Whether a removal let the element go: removing a node releases it and its subtree from the bridge's tables at once, so
 * an element under a removed one (a program's root inside a host element its parent removed) is no longer under a
 * node adopted from the page, and an operation on it would name nodes the page no longer has. */
export function isReleased(e: LElement): boolean {
  return !isConnected(e);
}
export function contains(outer: LElement, inner: LElement): boolean {
  return outer.contains(inner);
}

/** One of an element's listeners on the page: its type, function and phase, and the listen index for unlisten. */
class PageListener {
  constructor(readonly type: string, readonly fn: (event: Event) => void, readonly capture: boolean, readonly index: number) {}
}
/** An element's listeners, kept in the bridge node's renderer slot (`internals`), so they go with the node. */
class PageListeners {
  readonly list: PageListener[] = [];
}

// Delegated events. A bubbling event LUI handles is listened to once, at the document, and each element keeps its handler
// in the bridge node (setHandler): no command and no page listener per element. At the document, the handlers from the
// event's target up are taken first (the path is fixed as the event is dispatched, as the DOM fixes it, so an element an
// inner handler's patch removes still sees the event), then run innermost first, each with currentTarget its element,
// until one stops propagation.
//
// A non-bubbling event of such a type (a page's dispatchEvent(new Event('input'))) never reaches the document's bubble
// listener; a capture listener at the document sees it first and gives its target, if the target has a handler, a
// listener for this one event, so the handler runs at the target as a listener of its own would.
//
// Not delegated: capture-phase handlers, the types that do not bubble (focus, blur, mouseenter and mouseleave,
// pointerenter and pointerleave, load, error, scroll), and wheel and touch events (a document's listener for those is
// passive, so a handler could not prevent the default). A portal drawn into another window's document listens there.

/** Whether LUI's handlers for `type` are delegated. */
function delegable(type: string): boolean {
  switch (type) {
    case 'click': case 'dblclick': case 'contextmenu': case 'mousedown': case 'mouseup': case 'mousemove': case 'pointerdown':
    case 'pointermove': case 'pointerup': case 'pointercancel': case 'keydown': case 'keyup': case 'input': case 'change':
    case 'dragstart': case 'dragover': case 'drop': case 'submit':
      return true;
  }
  return false;
}

/** The delegated type indices LUI listens to at the document (by delegatedType index). */
const atDocument: boolean[] = [];
/** Each delegated type's name, by index (for a container that delegates the types already in use). */
const typeNames: string[] = [];
function delegatedTypeName(t: number): string {
  return typeNames[t]!;
}
let lastType = '';
let lastIndex = -1;

function typeIndex(type: string): number {
  if (type !== lastType) {
    lastIndex = delegatedType(type);
    lastType = type;
    while (typeNames.length <= lastIndex) typeNames.push('');
    typeNames[lastIndex] = type;
  }
  return lastIndex;
}

/** `root`'s listeners for every delegated type LUI uses (the document, or a portal's container in another document). */
function delegateAt(root: DomNode, type: string, t: number): void {
  delegate(root, type, (target: DomNode | null, event: Event) => dispatchDelegated(target, event, t));
  listenOnPage(root, type, (event: Event) => dispatchUnbubbled(event, t), LISTEN_CAPTURE);
}

/** `n`'s handler for the delegated type `t`, or null (read here: dom-stream's handlerOf asserts an empty slot non-null,
 * which compiled code refuses). */
function handlerAt(n: DomNode, t: number): ((event: Event) => void) | null {
  const own = n.handlers;
  if (own === null || t >= own.length) return null;
  const f = own[t];
  return f === undefined ? null : f;
}

/** The handlers from `target` up, each with its element, then run innermost first until one stops propagation. */
function dispatchDelegated(target: DomNode | null, event: Event, t: number): void {
  // Each element's page node is asked for now: a handler's patch may release an element further up the path.
  const nodes: Node[] = [];
  const fns: ((event: Event) => void)[] = [];
  for (let n = target; n !== null; n = n.parentNode) {
    const f = handlerAt(n, t);
    if (f !== null) {
      nodes.push(page(n));
      fns.push(f);
    }
  }
  if (fns.length === 0) return;
  try {
    for (let i = 0; i < fns.length; i++) {
      Object.defineProperty(event, 'currentTarget', { configurable: true, value: nodes[i]! });
      fns[i]!(event);
      if (event.cancelBubble) break;
    }
  } finally {
    Reflect.deleteProperty(event, 'currentTarget');
  }
}

/** A non-bubbling event, seen at the document as it starts down: its target's handler, at the target. */
function dispatchUnbubbled(event: Event, t: number): void {
  if (event.bubbles) return;
  const p = event.target as Node | null;
  if (p === null) return;
  const n = nodeAbove(p);
  if (n === null || page(n) !== p) return;
  const f = handlerAt(n, t);
  if (f === null) return;
  p.addEventListener(event.type, (e: Event) => { if (e === event) f(e); }, { once: true });
}

export function listen(e: LElement, type: string, fn: (event: Event) => void, capture: boolean): void {
  if (!capture && delegable(type)) {
    const t = typeIndex(type);
    if (atDocument[t] !== true) {
      atDocument[t] = true;
      delegateAt(doc(), type, t);
      for (const c of foreignContainers) delegateAt(c, type, t);
    }
    setHandler(e, t, fn);
    return;
  }
  const index = listenOnPage(e, type, fn, capture ? LISTEN_CAPTURE : 0);
  let own = e.internals as PageListeners | null;
  if (own === null) {
    own = new PageListeners();
    e.internals = own;
  }
  own.list.push(new PageListener(type, fn, capture, index));
}
export function unlisten(e: LElement, type: string, fn: (event: Event) => void, capture: boolean): void {
  if (!capture && delegable(type)) {
    setHandler(e, typeIndex(type), null);
    return;
  }
  const own = e.internals as PageListeners | null;
  if (own === null) return;
  const list = own.list;
  for (let i = 0; i < list.length; i++) {
    const l = list[i]!;
    if (l.type === type && l.fn === fn && l.capture === capture) {
      unlistenOnPage(e, l.index);
      list.splice(i, 1);
      return;
    }
  }
}
export function dispatchError(e: LElement): void {
  page(e).dispatchEvent(new Event('error'));
}

// Form fields: the live state is the page's, so a read flushes and asks it (LUI reads it only for controlled fields).
export const FIELD_NONE = 0, FIELD_INPUT = 1, FIELD_TEXT = 2, FIELD_SELECT = 3;
export function fieldKind(e: LElement): number {
  if (e.nodeType !== ELEMENT_NODE) return FIELD_NONE;
  const el = e as DomElement;
  if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return FIELD_NONE;
  const tag = el.localName;
  return tag === 'input' ? FIELD_INPUT : tag === 'textarea' ? FIELD_TEXT : tag === 'select' ? FIELD_SELECT : FIELD_NONE;
}
export function fieldValue(e: LElement): string {
  return (page(e) as HTMLInputElement).value;
}
export function setFieldValue(e: LElement, value: string): void {
  (e as DomElement).setPropString('value', value);
}
export function fieldChecked(e: LElement): boolean {
  return (page(e) as HTMLInputElement).checked;
}
export function setFieldChecked(e: LElement, checked: boolean): void {
  (e as DomElement).setPropBool('checked', checked);
}
export function setDefaultChecked(e: LElement, checked: boolean): void {
  (e as DomElement).setPropBool('defaultChecked', checked);
}

/** The end of an outermost commit: the page catches up. */
export function committed(): void {
  flushDom();
}

/** A page element a program mounts into, adopted into the bridge. */
export function mountPoint(e: Element): LElement {
  return adoptNode(e);
}
