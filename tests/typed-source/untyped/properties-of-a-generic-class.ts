// What code keeps on the constructor of a generic class (a service's dependencies), and what a class below it inherits.
const TARGET = "$di$target", DEPS = "$di$dependencies";
type Target = Function & { [TARGET]: Function; [DEPS]: { id: string; index: number }[] };
function store(id: string, target: Function, index: number): void {
  if ((target as Target)[TARGET] === target) (target as Target)[DEPS].push({ id, index });
  else { (target as Target)[DEPS] = [{ id, index }]; (target as Target)[TARGET] = target; }
}
interface Options { draggable?: boolean; hover?: string }
interface More extends Options { keys: string[] }
class Plain { readonly a: number; constructor(a: number) { this.a = a; } }
class Item<T extends Options = Options> extends Plain { protected readonly options: T | undefined; constructor(a: number, options: T | undefined) { super(a); this.options = options; } get text(): string { return this.a + ":" + this.options?.hover; } }
class Sub extends Item<More> { constructor(a: number) { super(a, { keys: ["k" + a], hover: "h" }); } keys(): string { return this.options!.keys.join(); } }
class Same extends Item<More> { }
class Box<T> { value: T; constructor(value: T) { this.value = value; } }
store("x", Plain, 0); store("y", Plain, 1); store("x", Item, 0); store("z", Item, 1); store("x", Sub, 0); store("b", Box, 2);
for (const c of [Plain, Item, Sub, Same, Box] as unknown as Target[]) console.log(c.name, c[DEPS].map((d) => d.id + d.index).join(), c[TARGET] === c);
console.log(new Item(1, { hover: "q" }).text, new Sub(2).keys(), new Box("v").value);
export {};
