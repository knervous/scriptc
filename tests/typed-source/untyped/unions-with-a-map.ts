// A variable that holds a map or something else.
interface Ext { id: string }
type Source = Ext | string;
type ValueSource = Source | Map<string, Source>;
interface Over { value: unknown; source?: ValueSource }
function merge(value: unknown, from: Source | undefined, existing: Over | undefined): Over | undefined {
  let source: ValueSource | undefined = from;
  if (typeof value === "object" && value !== null) {
    source = existing?.source ?? new Map<string, Source>();
    if (!(source instanceof Map)) { console.log("not a map"); return undefined; }
    for (const key of Object.keys(value as object)) { if (from) source.set(key, from); else source.delete(key); }
  }
  return { value, source };
}
const a = merge({ x: 1, y: 2 }, { id: "e" }, undefined)!;
console.log(a.source instanceof Map ? [...a.source.keys()].join() : "no");
const b = merge({ z: 1 }, "s", a)!;
console.log(a.source === b.source, (b.source as Map<string, Source>).size, merge(1, "t", undefined)!.source);
const held = (a.source as Map<string, Source>).get("x"); console.log(typeof held === "object" ? held.id : held);
console.log(merge({ q: 1 }, "s", { value: 1, source: "text" }) === undefined);
