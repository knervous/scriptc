// A type with nothing but a mark (`{ _brand: "Length" }`), whose values are numbers or texts asserted through any or unknown.
type Length = { _brand: "Length" };
interface Name { readonly _name: never }
const zero = 0 as any as Length, factor = 2 ** 26;
function toLength(lines: number, columns: number): Length { return (lines * factor + columns) as any as Length; }
function columns(length: Length): number { const n = length as any as number; return n - Math.floor(n / factor) * factor; }
function add(a: Length, b: Length): Length { let r = (a as any as number) + (b as any as number); if (r >= factor * 100) r = 0; return r as any as Length; }
const isZero = (length: Length): boolean => (length as any as number) === 0;
const name = (text: string): Name => text as unknown as Name;
class Node { readonly length: Length; constructor(length: Length) { this.length = length; } get empty(): boolean { return isZero(this.length); } }
const nodes = [new Node(zero), new Node(toLength(2, 5))], widths: (Length | null)[] = [null, toLength(1, 7)];
let sum: Length | undefined;
for (const node of nodes) sum = sum === undefined ? node.length : add(sum, node.length);
console.log(isZero(zero), columns(sum!), nodes.map((n) => n.empty), sum, zero === nodes[0]!.length, widths.map((w) => w && columns(w)));
const names = new Map<Name, Length>([[name("a"), toLength(0, 3)]]);
console.log(names.get(name("a")), names.has(name("b")), `${name("c")}`, JSON.stringify({ zero, at: toLength(1, 0) }));
let handle: ReturnType<typeof setTimeout> | null | undefined = undefined;
handle = 0 as unknown as ReturnType<typeof setTimeout>;
console.log(handle === null, !!handle); clearTimeout(handle);
