// The patcher's contract, as synchronous scenarios over real programs: keyed moves, clears, adopted roots with the page's
// own nodes, namespaces. patcher.test.ts runs this module three ways in Chromium (bundled as JavaScript over the page
// DOM, and compiled to WasmGC per call and over the DOM stream), and every lane must answer the same. Each scenario
// checks itself against what the DOM must be (its text, the hooks that ran) and answers its findings.
import { mountPoint } from "#dom";
import { Embedded, LazyMemory, contents, flushSync, h, lazy, only, program, setTemplates, templateCounts, type Attrs, type Next, type VElement } from "../src/index";

/** A small deterministic generator (the same sequence in every lane). */
class Rng {
  constructor(private seed: number) {}
  next(n: number): number {
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff;
    return this.seed % n;
  }
}

function host(): HTMLElement {
  const d = document.createElement("div");
  document.body.appendChild(d);
  return d;
}

/** Hooks that ran, by kind. */
class Hooks {
  made = 0;
  removed = 0;
}

interface ListModel {
  readonly keys: readonly number[];
}

/** A keyed list of `li`s under `ul`, each "<key>," (numeric keys), counting creations and removals. */
function numList(keys: readonly number[], hooks: Hooks): VElement {
  const items: VElement[] = [];
  for (const k of keys) {
    items.push(h("li", { ref: () => { hooks.made++; }, onRemove: () => { hooks.removed++; } }, String(k) + ",", k));
  }
  return h("ul", null, items);
}

/** The same list with string keys. */
function strList(keys: readonly number[], hooks: Hooks): VElement {
  const items: VElement[] = [];
  for (const k of keys) {
    items.push(h("li", { ref: () => { hooks.made++; }, onRemove: () => { hooks.removed++; } }, String(k) + ",", "k" + String(k)));
  }
  return h("ul", null, items);
}

function text(keys: readonly number[]): string {
  let s = "";
  for (const k of keys) s += String(k) + ",";
  return s;
}

/** The next key list: a permutation of `keys` with some removed and some new ones (from `fresh` up) inserted. */
function shuffle(rng: Rng, keys: readonly number[], fresh: number, kind: number): number[] {
  const out = keys.slice();
  if (kind === 0) {
    // Swap two.
    if (out.length > 1) {
      const a = rng.next(out.length), b = rng.next(out.length);
      const t = out[a]!;
      out[a] = out[b]!;
      out[b] = t;
    }
  } else if (kind === 1) {
    out.reverse();
  } else if (kind === 2) {
    // Rotate by one.
    if (out.length > 1) out.push(out.shift()!);
  } else if (kind === 3) {
    // Fisher-Yates.
    for (let i = out.length - 1; i > 0; i--) {
      const j = rng.next(i + 1);
      const t = out[i]!;
      out[i] = out[j]!;
      out[j] = t;
    }
  } else if (kind === 4) {
    // Remove a few.
    const n = 1 + rng.next(3);
    for (let i = 0; i < n && out.length > 0; i++) out.splice(rng.next(out.length), 1);
  } else if (kind === 5) {
    // Insert a few new ones.
    const n = 1 + rng.next(3);
    for (let i = 0; i < n; i++) out.splice(rng.next(out.length + 1), 0, fresh + i);
  } else {
    // Move one far, remove one, insert one.
    if (out.length > 2) {
      const from = rng.next(out.length);
      const moved = out.splice(from, 1)[0]!;
      out.splice(rng.next(out.length + 1), 0, moved);
      out.splice(rng.next(out.length), 1);
    }
    out.splice(rng.next(out.length + 1), 0, fresh);
  }
  return out;
}

/** Rounds of random reorders of a keyed list: after each, the DOM's text is the keys' and only new keys were made. */
function keyedRounds(numeric: boolean): string {
  const hooks = new Hooks();
  const root = host();
  const rng = new Rng(numeric ? 7 : 11);
  const first: number[] = [];
  for (let i = 1; i <= 24; i++) first.push(i);
  const view = (m: ListModel): VElement => (numeric ? numList(m.keys, hooks) : strList(m.keys, hooks));
  const app = program<ListModel, readonly number[]>({ init: only({ keys: first }), update: (keys: readonly number[], _m: ListModel): Next<ListModel, readonly number[]> => only({ keys }), view }, root);
  let keys: readonly number[] = first;
  let fresh = 100;
  let bad = 0;
  let wrongMade = 0;
  let wrongRemoved = 0;
  for (let round = 0; round < 120; round++) {
    const next = shuffle(rng, keys, fresh, round % 7);
    fresh += 3;
    let added = 0;
    let gone = 0;
    for (const k of next) if (keys.indexOf(k) < 0) added++;
    for (const k of keys) if (next.indexOf(k) < 0) gone++;
    const made = hooks.made, removed = hooks.removed;
    app.send(next);
    app.flush();
    if (root.textContent !== text(next)) bad++;
    if (hooks.made - made !== added) wrongMade++;
    if (hooks.removed - removed !== gone) wrongRemoved++;
    keys = next;
  }
  app.dispose();
  root.remove();
  return `rounds bad=${bad} made=${wrongMade} removed=${wrongRemoved} total=${hooks.made}/${hooks.removed}`;
}

/** Swaps at the ends and in the middle, the benchmark's swap, a reversal: the text, and no element made again. */
function keyedMoves(): string {
  const hooks = new Hooks();
  const root = host();
  const first: number[] = [];
  for (let i = 1; i <= 1000; i++) first.push(i);
  const app = program<ListModel, readonly number[]>({ init: only({ keys: first }), update: (keys: readonly number[], _m: ListModel): Next<ListModel, readonly number[]> => only({ keys }), view: (m: ListModel) => numList(m.keys, hooks) }, root);
  const out: string[] = [];
  const step = (next: readonly number[]): void => {
    app.send(next);
    app.flush();
    out.push(root.textContent === text(next) ? "ok" : "wrong");
  };
  const swapped = first.slice();
  swapped[1] = 999;
  swapped[998] = 2;
  step(swapped);
  step(first);
  const ends = first.slice();
  ends[0] = 1000;
  ends[999] = 1;
  step(ends);
  step(first.slice().reverse());
  step(first);
  out.push(`made=${hooks.made} removed=${hooks.removed}`);
  app.dispose();
  root.remove();
  return out.join(" ");
}

interface Clearing {
  readonly n: number;
  readonly keyed: boolean;
  readonly prefix: boolean;
}

/** Lists that empty: keyed and unkeyed, the whole list and a list after a kept head. onRemove runs for every child. */
function clears(): string {
  const hooks = new Hooks();
  const root = host();
  const view = (m: Clearing): VElement => {
    const items: VElement[] = [];
    if (m.prefix) items.push(h("li", { ref: () => { hooks.made++; }, onRemove: () => { hooks.removed++; } }, "head,", m.keyed ? -1 : null));
    for (let i = 0; i < m.n; i++) items.push(h("li", { ref: () => { hooks.made++; }, onRemove: () => { hooks.removed++; } }, String(i) + ",", m.keyed ? i : null));
    return h("ul", null, items);
  };
  const app = program<Clearing, Clearing>({ init: only({ n: 30, keyed: true, prefix: false }), update: (msg: Clearing, _m: Clearing) => only(msg), view }, root);
  const out: string[] = [];
  const step = (m: Clearing, want: string): void => {
    app.send(m);
    app.flush();
    out.push(root.textContent === want ? "ok" : `wrong(${root.textContent})`);
  };
  step({ n: 0, keyed: true, prefix: false }, "");
  step({ n: 30, keyed: true, prefix: false }, text(range(30)));
  step({ n: 30, keyed: false, prefix: false }, text(range(30)));
  step({ n: 0, keyed: false, prefix: false }, "");
  step({ n: 20, keyed: true, prefix: true }, "head," + text(range(20)));
  step({ n: 0, keyed: true, prefix: true }, "head,");
  step({ n: 20, keyed: false, prefix: true }, "head," + text(range(20)));
  step({ n: 0, keyed: false, prefix: true }, "head,");
  out.push(`made=${hooks.made} removed=${hooks.removed}`);
  app.dispose();
  out.push(`after=${hooks.removed}`);
  root.remove();
  return out.join(" ");
}

function range(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(i);
  return out;
}

/** An adopted root that holds the page's own nodes beside the view's: they stay, and the view's keep their place. */
function adoptedForeign(): string {
  const hooks = new Hooks();
  const root = host();
  const before = document.createElement("b");
  before.textContent = "B,";
  root.appendChild(before);
  const embedded = new Embedded<ListModel, readonly number[]>(() => ({
    init: only({ keys: [1, 2, 3] }), update: (keys: readonly number[], _m: ListModel): Next<ListModel, readonly number[]> => only({ keys }),
    view: (m: ListModel) => {
      const items: VElement[] = [];
      for (const k of m.keys) items.push(h("i", { onRemove: () => { hooks.removed++; } }, String(k) + ",", k));
      return contents(items);
    },
  }));
  const mount = embedded.attach(mountPoint(root));
  const after = document.createElement("u");
  after.textContent = "A,";
  root.appendChild(after);
  // The page's own nodes stay; the view's keep their order among themselves (where they stand beside the page's is not
  // the patcher's to know: an adopted root's own children are outside the view).
  const seen = (): string => {
    let view = "";
    let own = 0;
    for (let c = root.firstChild; c !== null; c = c.nextSibling) {
      if (c === before || c === after) own++;
      else view += c.textContent ?? "";
    }
    return `${own}:${view}`;
  };
  const out: string[] = [seen()];
  const step = (keys: readonly number[]): void => {
    embedded.send(keys);
    flushSync();
    out.push(seen());
  };
  step([3, 2, 1]);
  step([3, 2, 1, 4, 5]);
  step([]);
  step([6, 7]);
  step([7, 6]);
  mount.dispose();
  out.push(seen());
  out.push(`removed=${hooks.removed}`);
  root.remove();
  return out.join(" ");
}

interface Svg {
  readonly n: number;
}

/** Elements made by a patch inside an <svg> are SVG elements, inside a <foreignObject> HTML ones, and so are those of a
 * replaced child. */
function namespaces(): string {
  const root = host();
  const view = (m: Svg): VElement => {
    const dots: VElement[] = [];
    const cells: VElement[] = [];
    for (let i = 0; i < m.n; i++) {
      dots.push(h("circle", { class: "dot" }, null, i));
      cells.push(h("span", { class: "cell" }, String(i)));
    }
    return h("div", null, [
      h("svg", null, [
        h("g", null, dots),
        h("foreignObject", null, [h("div", null, cells)]),
        m.n % 2 === 0 ? h("rect", { class: "swap" }, null) : h("line", { class: "swap" }, null),
      ]),
      h("p", null, cells.length > 0 ? [h("em", { class: "html" }, "x")] : null),
    ]);
  };
  const app = program<Svg, number>({ init: only({ n: 0 }), update: (n: number, _m: Svg) => only({ n }), view }, root);
  app.send(3);
  app.flush();
  const SVG = "http://www.w3.org/2000/svg", HTML = "http://www.w3.org/1999/xhtml";
  const out: string[] = [];
  const check = (selector: string, ns: string): void => {
    const all = root.querySelectorAll(selector);
    let ok = all.length > 0;
    for (let i = 0; i < all.length; i++) if (all[i]!.namespaceURI !== ns) ok = false;
    out.push(`${selector}:${all.length}:${ok ? "ok" : "wrong"}`);
  };
  check(".dot", SVG);
  check(".cell", HTML);
  check(".swap", SVG);
  check(".html", HTML);
  app.send(4);
  app.flush();
  check(".swap", SVG);
  check(".dot", SVG);
  app.dispose();
  root.remove();
  return out.join(" ");
}

interface Dup {
  readonly keys: readonly number[];
}

/** Repeated keys and a key whose tag changed: every old node leaves, none is kept twice. */
function oddKeys(): string {
  const root = host();
  const view = (m: Dup): VElement => {
    const items: VElement[] = [];
    for (const k of m.keys) items.push(k < 0 ? h("b", null, String(-k) + ",", -k) : h("i", null, String(k) + ",", k));
    return h("div", null, items);
  };
  const app = program<Dup, readonly number[]>({ init: only({ keys: [1, 1, 2, 3] }), update: (keys: readonly number[], _m: Dup) => only({ keys }), view }, root);
  const out: string[] = [root.textContent ?? ""];
  const step = (keys: readonly number[]): void => {
    app.send(keys);
    app.flush();
    out.push(`${root.textContent}:${root.firstElementChild!.children.length}`);
  };
  step([2, 1]);
  step([3, -2, 1]);
  step([5, 5, 4]);
  step([4]);
  app.dispose();
  root.remove();
  return out.join(" ");
}


interface Item {
  readonly id: number;
  readonly label: string;
}

interface Lazy {
  readonly items: readonly Item[];
  /** The id drawn apart (fresh, not lazily), as a selected row is; 0 for none. */
  readonly apart: number;
}

/** lazy() across renders: an unchanged item is not drawn again, wherever it moved; the DOM is always the model's. */
function lazyRows(): string {
  const memory = new LazyMemory();
  let calls = 0;
  const row = (it: Item): VElement => {
    calls++;
    return h("li", null, it.label + ",");
  };
  const view = (m: Lazy): VElement => {
    const items: VElement[] = [];
    for (const it of m.items) items.push(it.id === m.apart ? h("li", { class: "apart" }, it.label + ",", it.id) : lazy(it.id, it, row, memory));
    memory.swap();
    return h("ul", null, items);
  };
  const made: Item[] = [];
  for (let i = 1; i <= 40; i++) made.push({ id: i, label: "r" + String(i) });
  const root = host();
  const app = program<Lazy, Lazy>({ init: only({ items: made, apart: 0 }), update: (m: Lazy, _o: Lazy) => only(m), view }, root);
  const out: string[] = [`first:${calls}`];
  const want = (items: readonly Item[]): string => {
    let t = "";
    for (const it of items) t += it.label + ",";
    return t;
  };
  const step = (name: string, m: Lazy): void => {
    calls = 0;
    app.send(m);
    app.flush();
    out.push(`${name}:${calls}:${root.textContent === want(m.items) ? "ok" : "wrong"}`);
  };
  step("same", { items: made, apart: 0 });
  step("apart5", { items: made, apart: 5 });
  step("apart30", { items: made, apart: 30 });
  step("none", { items: made, apart: 0 });
  const removed = made.slice();
  removed.splice(3, 1);
  step("remove", { items: removed, apart: 0 });
  const inserted = removed.slice();
  inserted.splice(10, 0, { id: 99, label: "new" });
  step("insert", { items: inserted, apart: 0 });
  const changed = inserted.slice();
  changed[20] = { id: changed[20]!.id, label: "changed" };
  step("change", { items: changed, apart: 0 });
  step("reverse", { items: changed.slice().reverse(), apart: 0 });
  step("back", { items: changed, apart: 0 });
  // The same item twice under one key: each place gets a subtree of its own.
  const twice = changed.slice(0, 5);
  twice.push(twice[2]!);
  step("twice", { items: twice, apart: 0 });
  step("twiceAgain", { items: twice, apart: 0 });
  app.dispose();
  root.remove();
  return out.join(" ");
}

/** A node as text with its attributes in order, and every text node apart (outerHTML, with text boundaries shown). */
function canon(n: Node): string {
  if (n.nodeType !== 1) return "'" + (n.nodeValue ?? "") + "'";
  const e = n as Element;
  const attrs: string[] = [];
  for (let i = 0; i < e.attributes.length; i++) {
    const a = e.attributes[i]!;
    attrs.push(a.name + "=" + a.value);
  }
  let s = "<" + (e.namespaceURI === "http://www.w3.org/1999/xhtml" ? "" : "ns:") + e.localName + " " + attrs.join(" ") + ">";
  for (let c = e.firstChild; c !== null; c = c.nextSibling) s += canon(c);
  return s + "</>";
}

interface Cards {
  readonly n: number;
  readonly round: number;
}

/** Attributes that differ from card to card in every kind Attrs has (the first card is the template's prototype). */
function cardAttrs(i: number, round: number, hooks: Hooks, clicks: Hooks): Attrs {
  const k = (i + round) % 5;
  return {
    class: k === 0 ? "" : k === 1 ? undefined : "card c" + String(k),
    id: k === 2 ? "card" + String(i) : undefined,
    style: k === 3 ? "color: red" : undefined,
    title: k === 4 ? "t&\"<>" : k === 1 ? "one" : undefined,
    value: k === 2 ? "v" : undefined,
    checked: k === 3 ? true : undefined,
    disabled: k === 4,
    placeholder: k === 0 ? "p" : undefined,
    href: k === 1 ? "#x" + String(i) : undefined,
    alt: k === 2 ? "" : undefined,
    tabIndex: k === 3 ? i : undefined,
    role: k === 4 ? "row" : undefined,
    hidden: k === 0 ? false : k === 1 ? true : undefined,
    draggable: k === 2 ? true : k === 3 ? false : undefined,
    "data-id": String(i),
    "data-state": k === 0 ? undefined : "s" + String(k),
    "aria-label": k === 1 ? "label " + String(i) : undefined,
    "aria-hidden": k === 4 ? "true" : undefined,
    attrs: k === 3 ? [{ name: "data-extra", value: "e" + String(i) }, { name: "lang", value: "en" }] : k === 4 ? [] : undefined,
    onClick: k === 0 || k === 2 ? () => { clicks.made++; } : undefined,
    ref: () => { hooks.made++; },
    onRemove: k === 1 ? () => { hooks.removed++; } : undefined,
    onMount: k === 2 ? () => { clicks.removed++; } : undefined,
  };
}

/** A card: a repeated shape (8 nodes), with a nested repeated shape (a pill: 3 children) inside. */
function card(i: number, round: number, hooks: Hooks, clicks: Hooks): VElement {
  const label = i % 3 === 0 ? "card " + String(i) : "x" + String(i * round);
  return h("div", cardAttrs(i, round, hooks, clicks), [
    h("span", { class: "label", onClick: () => { clicks.made += 10; } }, label),
    h("p", null, [h("b", null, "n"), h("i", { class: round % 2 === 0 ? "even" : "odd" }, String(round)), h("u", null, label)]),
    "tail " + String(i),
  ], i);
}

/** The same cards with templates on and off: the same DOM (attributes in order), the same hooks and clicks. */
function templatedCards(): string {
  const run = (on: boolean): string => {
    setTemplates(on);
    const hooks = new Hooks(), clicks = new Hooks();
    const root = host();
    const view = (m: Cards): VElement => {
      const cards: VElement[] = [];
      for (let i = 0; i < m.n; i++) cards.push(card(m.round % 2 === 0 ? i : m.n - 1 - i, m.round, hooks, clicks));
      return h("section", null, [h("h2", null, "cards"), h("div", { class: "list" }, cards)]);
    };
    const app = program<Cards, Cards>({ init: only({ n: 12, round: 0 }), update: (m: Cards, _o: Cards) => only(m), view }, root);
    const out: string[] = [canon(root)];
    const step = (m: Cards): void => {
      setTemplates(on);
      app.send(m);
      app.flush();
      out.push(canon(root));
    };
    step({ n: 12, round: 1 });
    step({ n: 20, round: 2 });
    step({ n: 20, round: 3 });
    step({ n: 6, round: 4 });
    // Every clickable element, clicked once.
    const spans = root.querySelectorAll("span.label");
    for (let i = 0; i < spans.length; i++) (spans[i] as HTMLElement).click();
    const cardsNow = root.querySelectorAll("div.list > div");
    for (let i = 0; i < cardsNow.length; i++) (cardsNow[i] as HTMLElement).click();
    out.push(`hooks=${hooks.made}/${hooks.removed} clicks=${clicks.made} mounts=${clicks.removed}`);
    app.dispose();
    out.push(`after=${hooks.removed}`);
    root.remove();
    return out.join("\n");
  };
  const before = templateCounts.clones, unfitBefore = templateCounts.unfit;
  const off = run(false);
  const on = run(true);
  const clones = templateCounts.clones - before;
  const unfit = templateCounts.unfit - unfitBefore;
  setTemplates(true);
  return `${on === off ? "same" : "DIFFERENT\n" + on + "\n----\n" + off} clones=${clones > 0 ? "some" : "none"} unfit=${unfit > 0 ? "some" : "none"} ${off.slice(off.lastIndexOf("hooks=")).split("\n").join(" ")}`;
}

/** Shapes a template must not take, or that the page parses otherwise: the same DOM as without templates, none cloned. */
function untemplated(): string {
  const shapes = (i: number): VElement[] => [
    // The parser closes a <p> at a <div>, and at a nested <p>.
    h("div", { class: "a" }, [h("p", null, [h("b", null, "x" + String(i)), h("p", null, "y")]), h("i", null, "z")]),
    // An empty text (a hole) in the prototype, and adjacent texts.
    h("div", { class: "b" }, [h("i", null, "x"), i === 0 ? null : "t", "u"]),
    // A form field, a custom element, an SVG.
    h("div", { class: "c" }, [h("input", { value: "v" + String(i) }, null), h("span", null, "s")]),
    h("x-card", { class: "d" }, [h("span", null, "a"), h("span", null, "b")]),
    h("div", { class: "e" }, [h("svg", null, [h("circle", null, null), h("rect", null, null)]), h("span", null, "b")]),
    // \r in a text.
    h("div", { class: "f" }, [h("span", null, "a\rb"), h("span", null, "b")]),
    // A text where the parser does not keep it (directly in a <tr>).
    h("table", null, [h("tbody", null, [h("tr", null, ["loose", h("td", null, "cell")]), h("tr", null, [h("td", null, "c")])])]),
  ];
  const run = (on: boolean): string => {
    setTemplates(on);
    const root = host();
    const view = (m: Cards): VElement => {
      const all: VElement[] = [];
      for (let i = 0; i < m.n; i++) for (const v of shapes(i)) all.push(v);
      return h("div", null, all);
    };
    const app = program<Cards, Cards>({ init: only({ n: 4, round: 0 }), update: (m: Cards, _o: Cards) => only(m), view }, root);
    const out = [canon(root)];
    app.send({ n: 8, round: 1 });
    app.flush();
    out.push(canon(root));
    app.dispose();
    root.remove();
    return out.join("\n");
  };
  const off = run(false);
  const clones = templateCounts.clones;
  const on = run(true);
  const cloned = templateCounts.clones - clones;
  setTemplates(true);
  return `${on === off ? "same" : "DIFFERENT\n" + on + "\n----\n" + off} clones=${cloned}`;
}


interface Ev {
  readonly n: number;
  /** What the inner handler does: 0 log, 1 stopPropagation, 2 stopImmediatePropagation, 3 remove the outer element,
   * 4 add a node and click it, 5 change the outer handler. */
  readonly mode: number;
  readonly outer: boolean;
  readonly added: boolean;
}

/** DOM events through LUI's handlers: order, currentTarget, stopping, text targets, focus, non-bubbling events, changes
 * and removals during dispatch. Every lane answers what a listener on each element would. */
function events(): string {
  const log: string[] = [];
  const root = host();
  let app: { send(msg: Ev): void } | null = null;
  const view = (m: Ev): VElement => {
    const inner = h("span", {
      id: "inner",
      onClick: (e: MouseEvent) => {
        log.push(`inner${m.n}:${e.currentTarget === document.getElementById("inner") ? "ct" : "no-ct"}`);
        if (m.mode === 1) e.stopPropagation();
        else if (m.mode === 2) e.stopImmediatePropagation();
        else if (m.mode === 3) {
          app!.send({ n: m.n + 1, mode: 0, outer: false, added: false });
          flushSync();
          log.push(`outerGone:${document.getElementById("outer") === null}`);
        } else if (m.mode === 4) {
          app!.send({ n: m.n + 1, mode: 0, outer: true, added: true });
          flushSync();
          document.getElementById("added")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        } else if (m.mode === 5) {
          app!.send({ n: m.n + 10, mode: 0, outer: true, added: false });
          flushSync();
        }
      },
      onInput: () => { log.push("input"); },
    }, "text");
    const field = h("input", { id: "field", onFocus: () => { log.push("focus"); }, onBlur: () => { log.push("blur"); } }, null);
    const added = m.added ? h("b", { id: "added", onClick: () => { log.push("added"); } }, "new") : null;
    if (!m.outer) return h("section", null, [h("p", null, [inner]), field]);
    return h("section", null, [
      h("div", {
        id: "outer", onClick: (e: MouseEvent) => { log.push(`outer${m.n}:${e.currentTarget === document.getElementById("outer") ? "ct" : "no-ct"}`); },
        onClickCapture: m.mode === 6 ? (e: MouseEvent) => { log.push(`capture${m.n}`); if (m.n === 8) e.stopPropagation(); } : undefined,
      }, [
        h("p", null, [inner]), added,
      ]),
      field,
    ]);
  };
  const p = program<Ev, Ev>({ init: only({ n: 0, mode: 0, outer: true, added: false }), update: (msg: Ev, _m: Ev) => only(msg), view }, root);
  app = p;
  const out: string[] = [];
  const set = (m: Ev): void => {
    p.send(m);
    p.flush();
  };
  const take = (name: string): void => {
    out.push(`${name}[${log.join(",")}]`);
    log.length = 0;
  };
  const inner = (): HTMLElement => document.getElementById("inner")!;
  inner().click();
  take("nested");
  set({ n: 1, mode: 1, outer: true, added: false });
  inner().click();
  take("stop");
  set({ n: 2, mode: 2, outer: true, added: false });
  inner().click();
  take("stopImmediate");
  set({ n: 3, mode: 0, outer: true, added: false });
  inner().firstChild!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  take("textTarget");
  inner().dispatchEvent(new MouseEvent("click", { bubbles: false }));
  take("unbubbled");
  inner().dispatchEvent(new Event("input"));
  inner().dispatchEvent(new Event("input", { bubbles: true }));
  take("input");
  const field = document.getElementById("field") as HTMLInputElement;
  field.focus();
  field.blur();
  take("focus");
  set({ n: 4, mode: 3, outer: true, added: false });
  inner().click();
  take("removeOuter");
  set({ n: 5, mode: 4, outer: true, added: false });
  inner().click();
  take("addAndClick");
  set({ n: 6, mode: 5, outer: true, added: false });
  inner().click();
  take("changeOuter");
  inner().click();
  take("after");
  set({ n: 7, mode: 6, outer: true, added: false });
  inner().click();
  take("capture");
  set({ n: 8, mode: 6, outer: true, added: false });
  inner().click();
  take("captureStops");
  set({ n: 9, mode: 0, outer: true, added: false });
  inner().click();
  take("captureGone");
  p.dispose();
  root.remove();
  return out.join(" ");
}


interface Kids {
  readonly step: number;
}

/** An element's children going from none to text, none, an element, none, and a hole beside a text, with templates on
 * and off: the same DOM, node for node. */
function nullChildren(): string {
  const run = (on: boolean): string => {
    setTemplates(on);
    const root = host();
    const kid = (step: number): VElement => {
      switch (step) {
        case 1: return h("span", { class: "k" }, "text");
        case 3: return h("span", { class: "k" }, [h("b", null, "el")]);
        case 5: return h("span", { class: "k" }, [null, "after"]);
        case 6: return h("span", { class: "k" }, ["before", false]);
        default: return h("span", { class: "k" }, step % 2 === 0 ? null : undefined);
      }
    };
    const view = (m: Kids): VElement => {
      const rows: VElement[] = [];
      for (let i = 0; i < 4; i++) rows.push(h("p", null, [kid(m.step), h("i", null, String(i))]));
      return h("div", null, rows);
    };
    const app = program<Kids, Kids>({ init: only({ step: 0 }), update: (m: Kids, _o: Kids) => only(m), view }, root);
    const out: string[] = [`${root.firstElementChild!.firstElementChild!.firstElementChild!.childNodes.length}`];
    for (const step of [1, 2, 3, 4, 5, 2, 6, 0]) {
      setTemplates(on);
      app.send({ step });
      app.flush();
      out.push(canon(root));
    }
    app.dispose();
    root.remove();
    return out.join("\n");
  };
  const off = run(false);
  const on = run(true);
  setTemplates(true);
  return `${on === off ? "same" : "DIFFERENT\n" + on + "\n----\n" + off} first=${off.slice(0, off.indexOf("\n"))}`;
}

/** Every scenario's findings, as one string (the same in every lane). */
type Shown = { show: boolean };

/** An embedded program whose host element its parent removes, then draws again, then the parent's own dispose: each
 * removal stops the embedded program (its subscription's stop runs) without touching nodes the removal let go. */
function embeddedRemoval(): string {
  const root = host();
  let stopped = 0;
  const panel = new Embedded<number, number>(() => ({
    init: only(0),
    update: (msg: number, _m: number) => only(msg),
    view: (m: number) => contents([h("span", { class: "p" }, String(m))]),
    subscriptions: () => [{ key: "life", start: () => () => { stopped++; } }],
  }));
  const view = (m: Shown): VElement => h("div", null, m.show ? h("section", panel.host(7), null) : null);
  const app = program<Shown, Shown>({ init: only({ show: true }), update: (m: Shown, _o: Shown) => only(m), view }, root);
  flushSync();
  const out: string[] = [canon(root)];
  app.send({ show: false });
  flushSync();
  out.push(canon(root), `stopped=${stopped}`);
  app.send({ show: true });
  flushSync();
  out.push(canon(root));
  app.dispose();
  out.push(`stopped=${stopped}`, `left=${root.childNodes.length}`);
  root.remove();
  return out.join(" ");
}

export function runAll(): string {
  return [
    `keyedRounds(num): ${keyedRounds(true)}`,
    `keyedRounds(str): ${keyedRounds(false)}`,
    `keyedMoves: ${keyedMoves()}`,
    `clears: ${clears()}`,
    `adoptedForeign: ${adoptedForeign()}`,
    `namespaces: ${namespaces()}`,
    `oddKeys: ${oddKeys()}`,
    `lazyRows: ${lazyRows()}`,
    `templatedCards: ${templatedCards()}`,
    `untemplated: ${untemplated()}`,
    `events: ${events()}`,
    `nullChildren: ${nullChildren()}`,
    `embeddedRemoval: ${embeddedRemoval()}`,
  ].join("\n");
}
