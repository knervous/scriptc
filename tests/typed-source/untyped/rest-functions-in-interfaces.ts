// functions with a rest parameter whose result is wider in the interface they go into
interface Action { id: string; run(...args: unknown[]): unknown }
const a: Action = { id: "a", run: (...args: unknown[]) => args.length };
console.log(a.run(2, 3));
const b: Action = { id: "a", run: async (...args: unknown[]) => args.length };
(b.run(2, 3) as Promise<number>).then((n) => console.log(n));
class C implements Action { id = "c"; run(...args: unknown[]): unknown { return args.join("+"); } }
const c: Action = new C(); console.log(c.run(2, 3), [a, c].map((x) => x.run("q", 1, 2)).join());
interface Action2 { id: string; run(...args: any[]): unknown }
const d: Action2 = { id: "a", run: (...args: any[]) => args[1] }; console.log(d.run(2, 3), d.run(1));
const e: Action2 = { id: "e", run: async (...args: any[]) => args[1] }; (e.run(2, 3) as Promise<number>).then((n) => console.log(n));
export {};
