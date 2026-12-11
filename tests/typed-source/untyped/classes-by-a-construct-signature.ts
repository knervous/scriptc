// `{ new(): Action }` takes a class below Action whose constructor has other parameters than Action's own.
abstract class Action { readonly desc: { id: string; f1?: boolean }; constructor(desc: { id: string; f1?: boolean }) { this.desc = desc; } abstract run(): string; }
const actions: Action[] = [];
function register(ctor: { new(): Action }): void {
  const action = new ctor(), { f1, ...rest } = action.desc;
  actions.push(action);
  console.log(rest.id, f1, Object.keys(rest).join(), action instanceof ctor);
}
register(class extends Action { constructor() { super({ id: "one" }); } run(): string { return "ran one"; } });
class Two extends Action { constructor() { super({ id: "two", f1: true }); } run(): string { return "ran " + this.desc.id; } }
register(Two);
const make = <T extends Action>(ctor: new (...args: any[]) => T, ...args: unknown[]): T => new ctor(...args);
class Three extends Action { readonly n: number; constructor(id: string, n: number) { super({ id }); this.n = n; } run(): string { return `${this.desc.id} ${this.n + 1}`; } }
const three = make(Three, "three", 3);
console.log(three.n, three.run(), actions.map((action) => action.run()).join());
export {};
