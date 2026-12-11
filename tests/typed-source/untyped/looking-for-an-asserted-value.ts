// `allowed.indexOf(value as T)` with an unknown value: any kind of value is looked for and not found.
export {};
function oneOf<T extends string | boolean>(value: unknown, fallback: T, allowed: T[]): T {
  const at = allowed.indexOf(value as T);
  return at === -1 ? fallback : allowed[at];
}
console.log(oneOf(undefined, true, [true, false, "active"]), oneOf("active", true, [true, false, "active"]), oneOf(5, "a", ["a", "b"]), oneOf("b", "a", ["a", "b"]), oneOf({}, "a", ["a"]));
const names = new Set(["x", "y"]), sizes = new Map([["x", 1]]);
const known = (name: unknown) => `${names.has(name as string)} ${sizes.has(name as string)} ${["x"].includes(name as string)}`;
console.log(known("x"), known(undefined), known(null), known(3));
class Node { id = 1; }
const node = new Node(), nodes = [node];
const held = (value: unknown) => nodes.includes(value as Node);
console.log(held(node), held(new Node()), held("n"), held(undefined));
