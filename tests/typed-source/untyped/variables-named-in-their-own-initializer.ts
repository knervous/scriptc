// A function that names the variable it is stored in, where the variable ends up untyped; and one captured by a function above it.
interface Id<T> { (...args: any[]): void; type: T }
const ids = new Map<string, Id<any>>(), seen: string[] = [];
let last: unknown;
function make<T>(name: string): Id<T> {
  if (ids.has(name)) return ids.get(name)!;
  const id = function (target: Function, key: string, index: number) {
    if (arguments.length !== 3) throw new Error("no");
    seen.push(`${typeof target} ${index} ${id === last}`);
  } as Id<T>;
  id.toString = () => name;
  ids.set(name, id);
  return id;
}
const a = make<{ x: number }>("a"); last = a;
(a as any)(make, undefined, 2); a(make, undefined, 1);
console.log(seen.join(), make("a") === a, String(a), `${a}`, a.toString(), a + "!");
const text: any = () => 1; text.toString = () => 5; console.log(String(text), `${text}` === "5");
