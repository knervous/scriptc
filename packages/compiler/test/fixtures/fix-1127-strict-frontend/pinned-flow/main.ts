// An `any` the program wrote (an annotation) is the author's pin, and it stays pinned through the forms that carry it
// on: destructuring a member declared `any`, for-of over it, a parameter its contextual signature types `any`, an
// element read through an `any` element or index type, a shorthand property. A library callback's parameter is not
// the program's pin and stays a site.
interface Crate { payload: any; tags: any[] }
type Table = Readonly<Record<string, any>>;
type Check = string | ((doc: any) => boolean);
interface Hooks { visit?(doc: any, depth: number): void }

const crate: Crate = { payload: { kind: "box", parts: [{ size: 2 }] }, tags: ["a", 1] };
const { payload: doc } = crate;
const { payload } = crate;
for (const part of doc.parts ?? []) console.log(part.size);
for (const tag of crate.tags) console.log(tag);

const table: Table = { width: 4 };
const anyList: any[] = [1, [2, 3]];
for (let i = 0; i < anyList.length; i++) {
  const item = anyList[i];
  if (Array.isArray(item)) console.log(item[0]);
}
console.log(table["width"], crate.tags[0]);

const checks: Check[] = ["plain", (d) => d.kind === "box"];
const hooks: Hooks = { visit(d, depth) { console.log(d.kind, depth); } };
const note: any = "kept";
const wrapped = { inner: { note }, payload };
console.log(checks.length, hooks.visit !== undefined, wrapped.inner.note, wrapped.payload.kind);

Promise.reject(new Error("x")).catch((e) => console.log(e));

// Not the program's pins: a guard's `any[]` over an `unknown`, and a member a declaration file declares `any`.
const parsed: unknown = JSON.parse("[4, 5]");
if (Array.isArray(parsed)) {
  for (const n of parsed) console.log(n);
  console.log(parsed[0]);
}
function reasonOf(r: PromiseRejectedResult): string {
  const { reason } = r;
  return String(reason);
}
console.log(reasonOf({ status: "rejected", reason: new Error("y") }));
