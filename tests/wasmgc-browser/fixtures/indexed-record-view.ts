// @native-any-only: the view is the untyped one
// A record with an `unknown` index signature, cast to a type that names keys it does not declare: the binding is a view of
// the same record, so what one pass writes the next pass reads.
interface Tag { kind: string; id?: string | number; [key: string]: unknown }
interface Meta { px?: number; py?: number; sel?: boolean; note?: string }
const tags = new Map<string, Tag>();
tags.set("a", { kind: "object", id: 1 });
tags.set("b", { kind: "light", px: 7 });
const tagOf = (key: string): Tag => tags.get(key)!;
let same = 0;
for (let pass = 0; pass < 3; pass++) {
  for (const key of ["a", "b"]) {
    const meta = tagOf(key) as Meta;
    const at = key === "a" ? 4 : 7, selected = key === "a";
    if (meta.px === at && meta.sel === selected) { same++; continue; }
    meta.px = at;
    meta.sel = selected;
    meta.py = (meta.py ?? 0) + 1;
  }
}
console.log(same, tagOf("a").px, tagOf("b").sel, JSON.stringify(tagOf("a")));
const total = (of: Meta): number => (of.px ?? 0) * 2;
function show(): void {
  const meta = tagOf("b") as Meta;
  console.log((meta.px ?? 0) + (meta.py ?? 0), meta.note === undefined, meta.note?.length ?? -1, tagOf("b").kind);
  console.log(total(meta));
}
show();
const maybe = (key: string): Tag | undefined => tags.get(key);
function mark(key: string): string {
  const meta = maybe(key) as Meta;
  try {
    meta.note = "seen";
    return meta.note;
  } catch (error) {
    return String(error instanceof TypeError);
  }
}
console.log(mark("a"), mark("none"), maybe("a")?.note, maybe("none"));
