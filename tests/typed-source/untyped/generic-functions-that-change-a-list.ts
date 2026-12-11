// `coalesceInPlace(actions)`: a generic function changes the list it is given, whose elements have another layout.
export {};
interface Act { id: string; run(): string }
class A implements Act { onlyA = 1; id: string; constructor(id: string) { this.id = id; } run(): string { return "a" + this.id; } }
class B implements Act { onlyB = 1; id: string; constructor(id: string) { this.id = id; } run(): string { return "b" + this.id; } }
function coalesceInPlace<T>(array: Array<T | undefined | null>): asserts array is Array<T> {
  let to = 0;
  for (let i = 0; i < array.length; i++) {
    if (!!array[i]) {
      array[to] = array[i];
      to += 1;
    }
  }
  array.length = to;
}
function insertInto<T>(array: T[], start: number, items: T[]): void { array.splice(start, 0, ...items); }
function splice<T>(array: T[], start: number, count: number, items: T[]): T[] {
  const result = array.splice(start, count);
  insertInto(array, start, items);
  return result;
}
function clean(primary: Array<Act | undefined>): string {
  const extra: Array<Act | undefined> = [];
  for (let i = 0; i < primary.length; i++) if (primary[i]!.id === "2") { extra[i] = primary[i]; primary[i] = undefined; }
  coalesceInPlace(primary);
  coalesceInPlace(extra);
  return `${primary.map((act) => act!.run()).join()} ${extra.map((act) => act!.run()).join()} ${primary.length} ${extra.length}`;
}
const list: Array<Act | undefined> = [new A("1"), new B("2"), { id: "3", run: () => "c3" }];
console.log(clean(list), list.length);
const names: Array<string | undefined> = ["a", undefined, "b"], nodes: A[] = [new A("x")], wide: Array<A | B> = [new B("w")];
coalesceInPlace(names);
console.log(names.join(), splice(nodes, 1, 0, [new A("y"), new A("z")]).length, nodes.map((node) => node.id).join(), splice(wide, 0, 1, nodes).length, wide.length);
