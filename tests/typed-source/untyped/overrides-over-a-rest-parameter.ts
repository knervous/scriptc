// `run(accessor, a: number, b?: string)` over `run(accessor, ...args: unknown[])`, called both ways.
interface Accessor { get(name: string): string }
abstract class Action { abstract run(accessor: Accessor, ...args: unknown[]): void | string; }
class One extends Action { run(accessor: Accessor, a: number, b?: string): string { return accessor.get("x") + (a + 1) + b; } }
class Two extends Action { override run(): void { console.log("two ran"); } }
class Three extends Action { run(accessor: Accessor, name = "none", list: number[] = []): string { list.push(4); return accessor.get(name) + list.join(); } }
class Four extends Three { override run(accessor: Accessor, name?: string, list?: number[]): string { return "four " + super.run(accessor, name, list); } }
const accessor: Accessor = { get: (name) => name + "!" }, list = [3];
for (const action of [new One(), new Two()] as Action[]) console.log(action.run(accessor, 5, "q"), action.run(accessor, 6));
for (const action of [new Three(), new Four()] as Action[]) console.log(action.run(accessor, "n", list), action.run(accessor));
console.log(new One().run(accessor, 1), new Three().run(accessor, undefined, list), new Four().run(accessor, "direct"), list.join());
export {};
