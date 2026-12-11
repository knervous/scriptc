// `this.computer.computeAsync!(options)` with an instance of a class: the method has its receiver.
export {};
interface Comp<A, R> { computeAsync?: (args: A, n: number) => R; computeSync?: (args: A) => R }
class Computer implements Comp<string, string> { private readonly name: string; constructor(name: string) { this.name = name; } computeAsync(args: string, n: number): string { return this.name + args + n; } }
class Op<A, R> { private readonly _c: Comp<A, R>; constructor(c: Comp<A, R>) { this._c = c; } run(a: A): R | undefined { if (this._c.computeAsync) { const f = (n: number) => this._c.computeAsync!(a, n); return f(2); } return undefined; } }
console.log(new Op(new Computer('x')).run('y'), new Op<string, string>({}).run('z'), new Op<number, number>({ computeAsync: (a, n) => a + n }).run(3));
// 16691
class Margin implements Comp<{ line: number }, string[]> { readonly k = "m"; computeSync(args: { line: number }): string[] { return [this.k + args.line]; } }
class One { private readonly c: Computer; constructor(c: Computer) { this.c = c; } run(): string { return this.c.computeAsync!("one", 1) + (this.c.computeAsync!)("two", 2); } }
class Sync<A, R> { private readonly c: Comp<A, R>; constructor(c: Comp<A, R>) { this.c = c; } run(a: A): R { return this.c.computeSync!(a); } }
console.log(new One(new Computer("z")).run(), new Sync(new Margin()).run({ line: 3 }).join());
