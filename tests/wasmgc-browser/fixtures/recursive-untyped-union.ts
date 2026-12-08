// @known-defect(engine): a for...of over a list the engine holds has no lowering on WasmGC
// @known-defect-expect: compile: island operation iterNew
// A recursive union with an untyped arm, the type class-name helpers take (`Part[] | Record<string, any> | string`):
// it is untyped as a whole, so nested lists, dictionaries and falsy values all work.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Part = Part[] | Record<string, any> | string | number | boolean | null | undefined;

function join(parts: Part[]): string {
  const kept: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (typeof part === "string" || typeof part === "number") kept.push(String(part));
    else if (Array.isArray(part)) kept.push(join(part));
    else if (typeof part === "object") for (const key of Object.keys(part)) if (part[key]) kept.push(key);
  }
  return kept.join(" ");
}

interface Row { name: string; parts: Part; more?: Part[] }
const rows: Row[] = [{ name: "a", parts: "x" }, { name: "b", parts: ["y", ["z", { on: true, off: 0 }]], more: [null, 7] }];
console.log(join(["top", false, ["b", ["c", null]], { d: true, e: "" }, 3, undefined]));
for (const row of rows) console.log(row.name, join([row.parts, row.more]), row.more?.length ?? "none");
