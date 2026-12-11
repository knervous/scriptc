// A variable that starts as Object.create(null), or is asserted to a type while it may be missing, is read as it is.
export {};
let cached: { original: string; normalized: string } = Object.create(null);
function normalize(home: string): string {
  let normalized = cached.original === home ? cached.normalized : undefined;
  if (!normalized) { normalized = home + "/"; cached = { original: home, normalized }; }
  return normalized;
}
console.log(normalize("/a"), normalize("/a"), normalize("/b"), cached.original);
interface Item { name: string; next: Item; count: number; list: string[] }
const raw: Item = Object.create(null);
raw.name = "x"; raw.count = 2;
console.log(raw.name, raw.next === undefined, raw.count, raw.list === undefined, Object.keys(raw).join());

function defaultOf(type: string | string[] | undefined) {
  const t = Array.isArray(type) ? type[0] : type as string;
  switch (t) {
    case "boolean": return false;
    case "integer": case "number": return 0;
    case "array": return [];
    case "object": return {};
    default: return null;
  }
}
console.log(defaultOf(undefined), defaultOf("number"), defaultOf(["boolean", "x"]), JSON.stringify(defaultOf("object")), defaultOf([]));
function nameOf(type: string | undefined, list: (number | null)[]): string {
  const t = type as string, n = list[0] as number;
  return (t ? "some" : "none") + (t === "x") + (t === undefined) + (t ?? "default") + (n === null) + (n || 7);
}
console.log(nameOf(undefined, [null]), nameOf("x", [3]), nameOf("y", []));
