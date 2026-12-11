// A list element past the end in a variable declared with null (as tests/wasmgc-browser/fixtures/nullable-variable-missing-element.ts).
interface N { id: string; next?: N }
class C { constructor(id: string) { this.id = id; } id: string; name(): string { return `C ${this.id}`; } }
const list: N[] = [{ id: "a" }, { id: "b" }], classes: C[] = [new C("x")];
function later(at: number): string {
  let node: N | null = null;
  node = list[at];
  if (node) return node.id;
  return "none";
}
function first(at: number): string {
  let node: C | null = classes[at];
  if (!node) return "no class";
  const name = node.name();
  node = null;
  return `${name} ${node === null}`;
}
function compared(at: number): string {
  let node: N | null = null;
  node = list[at];
  return node ? node.id : `missing ${node === null} ${node === undefined} ${node == null}`;
}
function loop(from: number): string {
  let node: C | null = null, at = from, tries = 0;
  do { node = classes[at--]; tries++; } while (!node && at >= 0);
  return `${node?.id} ${tries}`;
}
let shared: N | null = null;
function module(at: number): string {
  shared = list[at];
  return shared ? shared.id : "none";
}
function closure(at: number): string {
  let node: N | null = null;
  const read = (): string => (node ? node.id : "none");
  node = list[at];
  return read();
}
console.log(later(1), later(5), first(0), first(3), compared(0), compared(4), loop(2), module(0), module(7), closure(0), closure(9));
