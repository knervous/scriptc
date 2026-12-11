// A type argument's function takes less than its constraint's: the arguments it ignores are still evaluated, in order.
let n = 0;
const next = (): number => { n++; return n; };
interface Changes { total: number; at: number }
class State<T extends { update(value: number, why?: string): void }> {
  private readonly target: T;
  constructor(target: T) { this.target = target; }
  run(): void { this.target.update(1, "run" + next()); }
}
const seen: string[] = [];
new State({ update: () => { seen.push("none"); } }).run();
new State({ update: (v: number) => { seen.push("one " + v); } }).run();
new State({ update: (v: number, why?: string) => { seen.push("two " + v + why); } }).run();
function call<F extends (c: Changes, extra: number) => void>(f: F): void { f({ total: next(), at: 2 }, next()); }
call(() => { seen.push("short"); });
call((c) => { seen.push("c" + c.total); });
console.log(seen.join(), n);
export {};
