// Templates by shape: the patcher's creation of a repeated subtree (a table's rows) as one clone of HTML the page parsed
// once, instead of node by node. Solid's compiler sees a view's static parts at its call site; LUI sees shapes. A
// subtree's shape is its tags, its child counts and its node kinds. Its attributes and texts are not part of it.
//
// The first subtree of a shape that create() makes is kept as the shape's prototype: a copy of its vnodes with no DOM.
// The second builds a template from the prototype's HTML (renderToString, in the order create() applies attributes),
// and checks the page's parse against the prototype node by node. A shape the page parsed differently (the parser
// moves and merges what it may: a <div> in a <p>, text in a <tr>) is never templated. A later subtree of the shape is
// a clone, bound to its vnodes, and patched from the prototype to itself: its attributes and texts where they differ.
// The clone holds what create(prototype) would have made, so the patch leaves what create(subtree) would make, but the
// attribute order (which only `attributes` and outerHTML show).
//
// Only the HTML namespace, and nothing whose state is not its markup: no form fields, no raw-text elements, no custom
// elements (a clone from the template's inert document would upgrade on insertion, not when made), no portals, no URLs
// while a URL resolver is installed (create() resolves them), no empty or adjacent texts (the parser drops and merges
// them), and no \r or NUL anywhere (the parser normalizes them).
import { type LTemplate, makeTemplate, templateMatches } from '#dom';
import { renderToString } from './static';
import type { Attrs, VElement, VNode } from './vdom';

/** One shape's prototype: its vnodes (no DOM), how often it was made, its template once built, or dead (never). */
export class Shape {
  hits = 1;
  template: LTemplate | null = null;
  dead = false;
  /** Each prototype element's attributes as create() sets them (attrMask), in document order. */
  readonly masks: number[] = [];
  constructor(readonly proto: VElement) {
    collectMasks(proto, this.masks);
  }
}

function collectMasks(v: VNode, out: number[]): void {
  if (v.kind === 'text') return;
  out.push(attrMask(v.attrs));
  for (const c of v.children) collectMasks(c, out);
}

/** The most nodes a templated subtree may have (larger subtrees rarely repeat, and their prototype costs a copy). */
const MAX_NODES = 64;
/** Prototypes per bucket (subtrees with the same child count). */
const PER_BUCKET = 8;
const BUCKETS = 17;

const buckets: Shape[][] = [];
for (let i = 0; i < BUCKETS; i++) buckets.push([]);

let enabled = true;

/** What templating did so far: templates built, shapes the page parsed otherwise (never templated), clones made. */
export class TemplateCounts {
  built = 0;
  refused = 0;
  clones = 0;
  /** Subtrees of a templated shape made by create() because their attributes would not have kept create()'s order. */
  unfit = 0;
}
export const templateCounts = new TemplateCounts();

/**
 * Templates on or off (on by default). Off, every subtree is made node by node, and the shapes seen so far are
 * forgotten.
 */
export function setTemplates(on: boolean): void {
  enabled = on;
  if (!on) for (const b of buckets) b.length = 0;
}

/** The shape `v` matches with a template ready, or null; `urls` says a URL resolver is installed. Called by create(). */
export function shapeFor(v: VElement, urls: boolean): Shape | null {
  if (!enabled || urls) return null;
  const n = v.children.length;
  if (n < 2 || n >= BUCKETS) return null;
  const bucket = buckets[n]!;
  for (const s of bucket) {
    if (s.proto.tag !== v.tag || !sameShape(s.proto, v)) continue;
    if (s.dead) return null;
    if (s.template === null) {
      s.hits++;
      s.template = build(s.proto);
      if (s.template === null) {
        s.dead = true;
        templateCounts.refused++;
        return null;
      }
      templateCounts.built++;
    }
    // The clone lists its attributes in the prototype's order; patching keeps an attribute's place and removing one keeps
    // the others', so the instance's attributes come out in create()'s order only if each element's are an ordered
    // subset of its prototype's. Otherwise this instance is made as create() makes it.
    if (!fits(s.proto, v, s.masks, new Counter())) {
      templateCounts.unfit++;
      return null;
    }
    templateCounts.clones++;
    return s;
  }
  // A new shape: kept as a prototype if it can be one, else as a dead shape (its tags alone), so the next subtree of
  // the shape stops at the match; in place of a shape seen only once when the bucket is full.
  const copy = copyEligible(v, new Counter());
  let shape: Shape;
  if (copy !== null && copy.kind === 'element') shape = new Shape(copy);
  else {
    shape = new Shape(skeleton(v));
    shape.dead = true;
  }
  if (bucket.length < PER_BUCKET) bucket.push(shape);
  else {
    for (let i = 0; i < bucket.length; i++) {
      if (bucket[i]!.hits === 1 && bucket[i]!.template === null) {
        bucket[i] = shape;
        break;
      }
    }
  }
  return null;
}

/** The same tags, child counts and node kinds. */
function sameShape(p: VNode, v: VNode): boolean {
  if (p.kind === 'text') return v.kind === 'text';
  if (v.kind !== 'element' || p.tag !== v.tag) return false;
  const pc = p.children, vc = v.children;
  if (pc.length !== vc.length) return false;
  for (let i = 0; i < pc.length; i++) if (!sameShape(pc[i]!, vc[i]!)) return false;
  return true;
}

/** `v`'s tags and node kinds only (a dead shape's record: never cloned, never rendered). */
function skeleton(v: VElement): VElement {
  const children: VNode[] = [];
  for (const c of v.children) children.push(c.kind === 'text' ? { kind: 'text', text: '', hole: false, dom: null } : skeleton(c));
  return { kind: 'element', tag: v.tag, key: null, numKey: NaN, attrs: NO_ATTRS, children, lazyArg: null, handlers: 0, handlersHi: 0,
    dom: null, listener: null };
}

const NO_ATTRS: Attrs = {};

/**
 * Which attributes create() puts on an element for `a`, one bit each in the order applyAttrs sets them (string fields
 * when defined, flags when true, draggable when defined; extra attributes are compared apart).
 */
function attrMask(a: Attrs): number {
  let m = 0;
  if (a.type !== undefined) m |= 1;
  if (a.class !== undefined) m |= 1 << 1;
  if (a.id !== undefined) m |= 1 << 2;
  if (a.style !== undefined) m |= 1 << 3;
  if (a.title !== undefined) m |= 1 << 4;
  if (a.value !== undefined) m |= 1 << 5;
  if (a.checked === true) m |= 1 << 6;
  if (a.disabled === true) m |= 1 << 7;
  if (a.placeholder !== undefined) m |= 1 << 8;
  if (a.href !== undefined) m |= 1 << 9;
  if (a.crossorigin !== undefined) m |= 1 << 10;
  if (a.src !== undefined) m |= 1 << 11;
  if (a.alt !== undefined) m |= 1 << 12;
  if (a.tabIndex !== undefined) m |= 1 << 13;
  if (a.role !== undefined) m |= 1 << 14;
  if (a.hidden === true) m |= 1 << 15;
  if (a.draggable !== undefined) m |= 1 << 16;
  if (a['data-id'] !== undefined) m |= 1 << 17;
  if (a['data-slot'] !== undefined) m |= 1 << 18;
  if (a['data-state'] !== undefined) m |= 1 << 19;
  if (a['aria-label'] !== undefined) m |= 1 << 20;
  if (a['aria-hidden'] !== undefined) m |= 1 << 21;
  if (a['aria-pressed'] !== undefined) m |= 1 << 22;
  if (a['aria-expanded'] !== undefined) m |= 1 << 23;
  return m;
}

/** Whether each element of `v` sets an ordered subset of the attributes its prototype element `p` sets. */
function fits(p: VNode, v: VNode, masks: readonly number[], at: Counter): boolean {
  if (p.kind === 'text' || v.kind === 'text') return true;
  const pm = masks[at.nodes++]!;
  if (v.attrs !== p.attrs) {
    if ((attrMask(v.attrs) & ~pm) !== 0) return false;
    if (!extrasFit(p.attrs.attrs, v.attrs.attrs)) return false;
  }
  const pc = p.children, vc = v.children;
  for (let i = 0; i < vc.length; i++) if (!fits(pc[i]!, vc[i]!, masks, at)) return false;
  return true;
}

/** `next`'s extra attribute names: distinct, none of Attrs' own, and in `proto`'s order (a subsequence of its names). */
function extrasFit(proto: readonly { name: string }[] | undefined, next: readonly { name: string }[] | undefined): boolean {
  if (next === undefined || next.length === 0) return true;
  if (proto === undefined) return false;
  let j = 0;
  for (const x of next) {
    const name = x.name.toLowerCase();
    while (j < proto.length && proto[j]!.name.toLowerCase() !== name) j++;
    if (j === proto.length) return false;
    j++;
  }
  return true;
}

class Counter {
  nodes = 0;
}

/** Tags a template never holds (see the top of this file). */
function excluded(tag: string): boolean {
  switch (tag) {
    case 'svg': case 'math': case 'input': case 'textarea': case 'select': case 'option': case 'optgroup': case 'datalist':
    case 'script': case 'style': case 'title': case 'xmp': case 'iframe': case 'noembed': case 'noframes': case 'noscript':
    case 'plaintext': case 'pre': case 'listing': case 'template': case 'image': case 'object': case 'embed': case 'frameset':
    case 'frame': case 'head': case 'body': case 'html': case 'base': case 'link': case 'meta': case 'slot':
      return true;
  }
  return false;
}

/** The names of Attrs' own attributes, which an extra attribute must not repeat (the parser keeps the first). */
function recordName(name: string): boolean {
  switch (name) {
    case 'type': case 'class': case 'id': case 'style': case 'title': case 'value': case 'checked': case 'disabled':
    case 'placeholder': case 'href': case 'crossorigin': case 'src': case 'alt': case 'tabindex': case 'role': case 'hidden':
    case 'draggable': case 'data-id': case 'data-slot': case 'data-state': case 'aria-label': case 'aria-hidden':
    case 'aria-pressed': case 'aria-expanded':
      return true;
  }
  return false;
}

/** A copy of `v`'s vnodes with no DOM, or null when `v` cannot be a prototype. */
function copyEligible(v: VNode, count: Counter): VNode | null {
  if (++count.nodes > MAX_NODES) return null;
  if (v.kind === 'text') {
    if (v.text === '' || !plain(v.text)) return null;
    return { kind: 'text', text: v.text, hole: false, dom: null };
  }
  if (!htmlTag(v.tag) || excluded(v.tag) || !eligibleAttrs(v.attrs)) return null;
  const children: VNode[] = [];
  let lastText = false;
  for (const c of v.children) {
    if (c.kind === 'text') {
      if (lastText) return null;
      lastText = true;
    } else {
      lastText = false;
    }
    const copy = copyEligible(c, count);
    if (copy === null) return null;
    children.push(copy);
  }
  return { kind: 'element', tag: v.tag, key: null, numKey: NaN, attrs: v.attrs, children, lazyArg: null, handlers: 0, handlersHi: 0,
    dom: null, listener: null };
}

/** A lowercase ASCII tag with no dash (no custom element): what createElement and the parser name alike. */
function htmlTag(tag: string): boolean {
  if (tag.length === 0) return false;
  for (let i = 0; i < tag.length; i++) {
    const c = tag.charCodeAt(i);
    const letter = c >= 97 && c <= 122;
    if (!(letter || (i > 0 && c >= 48 && c <= 57))) return false;
  }
  return true;
}

/** No \r and no NUL (the parser normalizes both). */
function plain(s: string): boolean {
  return s.indexOf('\r') < 0 && s.indexOf('\u0000') < 0;
}

function plainOrAbsent(s: string | undefined): boolean {
  return s === undefined || plain(s);
}

function eligibleAttrs(a: Attrs): boolean {
  if (a.portalInto !== undefined) return false;
  if (!(plainOrAbsent(a.type) && plainOrAbsent(a.class) && plainOrAbsent(a.id) && plainOrAbsent(a.style) && plainOrAbsent(a.title)
    && plainOrAbsent(a.value) && plainOrAbsent(a.placeholder) && plainOrAbsent(a.href) && plainOrAbsent(a.crossorigin)
    && plainOrAbsent(a.src) && plainOrAbsent(a.alt) && plainOrAbsent(a.role) && plainOrAbsent(a['data-id'])
    && plainOrAbsent(a['data-slot']) && plainOrAbsent(a['data-state']) && plainOrAbsent(a['aria-label'])
    && plainOrAbsent(a['aria-hidden']) && plainOrAbsent(a['aria-pressed']) && plainOrAbsent(a['aria-expanded']))) return false;
  const extra = a.attrs;
  if (extra !== undefined) {
    const seen = new Set<string>();
    for (const x of extra) {
      const name = x.name.toLowerCase();
      if (!attrName(name) || recordName(name) || seen.has(name) || !plain(x.value)) return false;
      seen.add(name);
    }
  }
  return true;
}

/** A plain attribute name: a letter, then letters, digits, `-`, `_`, `.` or `:`. */
function attrName(name: string): boolean {
  if (name.length === 0) return false;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    const ok = (c >= 97 && c <= 122) || (i > 0 && ((c >= 48 && c <= 57) || c === 45 || c === 95 || c === 46 || c === 58));
    if (!ok) return false;
  }
  return true;
}

/** The prototype's template, if the page parses its HTML into exactly its nodes. */
function build(proto: VElement): LTemplate | null {
  const t = makeTemplate(renderToString(proto));
  if (t === null) return null;
  const types: number[] = [], counts: number[] = [], names: string[] = [], texts: string[] = [];
  expect(proto, types, counts, names, texts);
  return templateMatches(t, types, counts, names, texts) ? t : null;
}

/** The nodes a clone of `v` must have, in document order: node type, child count, local name and text. */
function expect(v: VNode, types: number[], counts: number[], names: string[], texts: string[]): void {
  if (v.kind === 'text') {
    types.push(3);
    counts.push(0);
    names.push('');
    texts.push(v.text);
    return;
  }
  types.push(1);
  counts.push(v.children.length);
  names.push(v.tag);
  texts.push('');
  for (const c of v.children) expect(c, types, counts, names, texts);
}
