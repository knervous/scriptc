// @options: {"interfaceClassArms": true}
// A field read of a value that many record shapes can be, and a record that stands for a page object: the compiler
// calls one shared reader per field and type (SCRIPTC_WASMGC_NO_SHARED_UNION_READS=1 and
// SCRIPTC_WASMGC_NO_SHARED_PAGE_PATHS=1 paste each read in place). Every read answers as JavaScript's does: one property
// read on the page object per source read, a missing field undefined, and two record types that name a field alike but
// type it apart (two typed arrays, two functions, two lists) each converted by their own type.
const page: any = globalThis;
const fromPage = (text: string): any => page.eval(`(${text})`);

/* Many literal shapes behind one interface. */
interface Style {
  width?: number;
  label?: string;
  on?: boolean;
  tint?: { r: number; g: number } | null;
  "line-gap"?: number | null;
  pick?: (n: number) => number;
}
const patches: Style[] = [
  {},
  { width: 0 },
  { label: "" },
  { on: false },
  { tint: null },
  { tint: { r: 1, g: 2 }, width: 7 },
  { "line-gap": null },
  { "line-gap": 3, label: "gap" },
  { pick: (n) => n + 1 },
  { width: undefined, label: "u" },
];
const base: Style = { width: 10, label: "base", on: true, tint: { r: 9, g: 9 }, "line-gap": 1, pick: (n) => n * 2 };
function merge(over: Style): Style {
  return {
    width: over.width ?? base.width,
    label: over.label ?? base.label,
    on: over.on ?? base.on,
    tint: over.tint ?? base.tint,
    "line-gap": over["line-gap"] ?? base["line-gap"],
    pick: over.pick ?? base.pick,
  };
}
const show = (s: Style): string => [s.width, s.label, s.on, s.tint?.r, s.tint === null, s["line-gap"], s.pick?.(5)].map(String).join(" ");
for (const p of patches) console.log(show(p), "|", show(merge(p)));

/* The same interface standing for page objects, a getter counted. */
const pagePatches: Style[] = [
  fromPage("{ width: 4 }"),
  fromPage("{ label: 'page', on: false, tint: { r: 5, g: 6 } }"),
  fromPage("{ tint: null, 'line-gap': 8, pick(n) { return n * 100 + (this['line-gap'] ?? 0); } }"),
];
for (const p of pagePatches) console.log(show(p), "|", show(merge(p)));
const counted: { n: number } = page.auditMakeAccessor();
console.log(counted.n + counted.n, page.auditAccessorHits());

/* A discriminated union, told apart and read by a shared field. */
type Shape = { kind: "dot"; at: number } | { kind: "bar"; at: number; to: number } | { kind: "note"; at: number; text: string };
const shapes: Shape[] = [{ kind: "dot", at: 1 }, { kind: "bar", at: 2, to: 5 }, { kind: "note", at: 3, text: "hi" }];
const span = (s: Shape): string => (s.kind === "bar" ? `${s.at}-${s.to}` : s.kind === "note" ? `${s.at}:${s.text}` : `${s.at}`);
console.log(shapes.map(span).join(" "), shapes.reduce((sum, s) => sum + s.at, 0), shapes.map((s) => s.kind).join(","));

/* Fields of one name and different types, read from page objects. */
interface Counted { data: Uint8Array; run: (a: number) => string; items: number[] }
interface Named { data: Float32Array; run: (a: string) => number; items: string[] }
const c: Counted = fromPage("{ data: new Uint8Array([1, 255]), run: (a) => 'n' + a, items: [1, 2] }");
const n: Named = fromPage("{ data: new Float32Array([0.5, 2.5]), run: (a) => a.length, items: ['a', 'b'] }");
console.log(c.data[1], n.data[0], c.data.length + n.data.length, c.run(4), n.run("four"), c.items[1]! + 1, n.items[1]! + 1);

/* Writes to a record that stands for a page object land on the page object, each as its type. */
interface Slot { count: number; name: string; extra?: number; next: Slot | null; tags: string[] }
const slot: Slot = fromPage("globalThis.__slot = { count: 1, name: 'a', next: null, tags: [] }");
slot.count += 1;
slot.name = `${slot.name}b`;
slot.extra = slot.count * 2;
slot.next = { count: 7, name: "inner", next: null, tags: ["t"] };
slot.tags = ["x", "y"];
console.log(page.eval("JSON.stringify(globalThis.__slot)"));
slot.extra = undefined;
console.log(slot.extra, slot.next.count, slot.tags.length, page.eval("String(globalThis.__slot.extra) + ' ' + ('extra' in globalThis.__slot)"));

/* A compiled record the page reshapes, read and written afterwards through the same readers. */
const own: Slot = { count: 5, name: "own", extra: 3, next: null, tags: ["k"] };
page.auditKeep(own);
page.eval("(() => { const o = auditKept(); o.fresh = 1; o.count = 50; Object.defineProperty(o, 'name', { get() { return 'seen' + this.count; }, configurable: true }); })()");
own.count += 1;
console.log(own.count, own.name, own.extra, own.tags[0], page.auditKeys(own));
