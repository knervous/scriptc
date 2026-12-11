// `this` in a TypeScript function is the object it is called on.
interface Renderer { prefix: string; item: (this: Renderer, text: string) => string; list: (this: Renderer, items: string[]) => string }
const renderer: any = { prefix: "- " };
renderer.item = function (this: Renderer, text: string): string { return this.prefix + text; };
renderer.list = function (this: Renderer, items: string[]): string { return items.map((x) => this.item(x)).join("\n"); };
console.log(renderer.list(["a", "b"]));
const typed: Renderer = renderer;
console.log(typed.list(["c"]));

function once<T extends Function>(this: unknown, fn: T): T {
  const self = this;
  let called = false, result: unknown;
  return function () {
    if (called) return result;
    called = true;
    return result = fn.apply(self, arguments);
  } as unknown as T;
}
let runs = 0;
const first = once((a: number, b: number) => { runs++; return a + b; });
console.log(first(1, 2), first(5, 5), runs);
function receiver(this: { name: string } | undefined, mark: string): string { return (this ? this.name : "none") + mark; }
console.log(receiver.call({ name: "x" }, "!"), receiver.apply({ name: "y" }, ["?"]), receiver.call(undefined, "."));
