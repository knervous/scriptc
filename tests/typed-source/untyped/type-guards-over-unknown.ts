// `const thing = obj as Options` in a type guard, and beside one: the value can be anything, and the program finds out what it is.
export {};
class Uri { path: string; constructor(path: string) { this.path = path; } }
interface Options { id?: string | null; uri?: Uri | null }
type Updates = Omit<Options, "id"> & { ids?: string[] | null };
interface Shape { kind: string; size(): number }
class Box implements Shape { kind = "box"; size(): number { return 4; } }

function isOptions(obj: unknown): obj is Options {
  const thing = obj as Options;
  return thing && typeof thing === "object" && (!thing.id || typeof thing.id === "string") && (!thing.uri || thing.uri instanceof Uri);
}
function isUpdates(obj: unknown): obj is Updates {
  const thing = obj as Updates | Options;
  return thing && typeof thing === "object" && (!(thing as Updates).ids || Array.isArray((thing as Updates).ids)) &&
    !(thing as Options).id && (!thing.uri || thing.uri instanceof Uri);
}
function isShape(obj: Shape | Uri | string | undefined): obj is Shape {
  const candidate = obj as Shape;
  return typeof candidate?.size === "function" && typeof candidate.kind === "string";
}
function read(first?: unknown, second?: unknown): string {
  const key = typeof first === "string" ? first : undefined;
  const options = isOptions(first) ? first : isOptions(second) ? second : {};
  return `${key} ${options.id} ${options.uri?.path}`;
}
function size(value: unknown): number {
  const shape = value as Shape;
  if (!shape) return -1;
  return typeof shape.size === "function" ? shape.size() : 0;
}
class Holder { item!: Box; has(): boolean { return this.item && this.item.size() > 3; } }
// Not in doubt: the variable keeps its type.
function twice(value: unknown): number {
  const n = value as number;
  return n * 2;
}

const list: unknown[] = ["text", undefined, null, 5, {}, { id: "a" }, { id: 4 }, { uri: new Uri("/p") }, { uri: "no" }, { ids: ["x"] }, new Box()];
for (const value of list) console.log(!!isOptions(value), !!isUpdates(value), read(value), "|", read("k", value), "|", size(value));
for (const value of [new Box(), new Uri("/u"), "s", undefined]) console.log(isShape(value) ? value.size() : "no");
const holder = new Holder(), before = holder.has();
holder.item = new Box();
console.log(!!isUpdates({ ids: 4 }), twice(21), before ? "yes" : "no", holder.has());
