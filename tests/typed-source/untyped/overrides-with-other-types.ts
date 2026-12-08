// Overrides whose types differ from the method they override, called both ways; async ones among them.
class Ed { n = 1; }
type Opt = { by?: number; tag?: string };
abstract class Cmd {
  ran = 0;
  abstract run(ed: Ed, args: unknown): void | Promise<void>;
  dispose(): void { this.ran = -1; }
  log(text: string): string { return "base:" + text; }
  focus(): void { this.ran += 100; }
  children(): Cmd | string { return "none"; }
  opts(o: { a: number }): void { o.a++; }
  async load(n: number): Promise<number> { await null; return n + 1; }
  later(): Promise<string> { return Promise.resolve("base"); }
}
class Plain extends Cmd { run(ed: Ed): void { this.ran += ed.n; } children(): Plain { return this; } }
class WithArgs extends Cmd {
  run(ed: Ed, args?: Partial<Opt> | null): void { this.ran += args?.by ?? 1000; if (args) args.by = 7; }
  async dispose(): Promise<string> { await null; return "gone"; }
  log(text: string | Error): string { return text instanceof Error ? "err:" + text.message : "own:" + text; }
  focus(fromRight?: boolean): void { this.ran += fromRight ? 2 : 1; }
  opts(o: { a: number; b: number }): void { o.b = 5; }
  async load(n: number): Promise<number> { return (await super.load(n)) * 10; }
  async later(): Promise<string> { await null; return "own"; }
}
class Later extends Cmd { async run(ed: Ed, args: Opt): Promise<void> { await null; this.ran += args.by!; ed.n = 3; } }
const ed = new Ed(), plain = new Plain(), own = new WithArgs(), later = new Later();
const arg: Opt = { by: 4 };
const all: Cmd[] = [plain, own, later];
const waits: (void | Promise<void>)[] = [];
for (const c of all) waits.push(c.run(ed, arg));
console.log(waits.map((w) => w === undefined), arg.by, plain.ran, own.ran);
own.run(ed); own.run(ed, null); own.run(ed, { by: 2 });
console.log(own.ran, all.map((c) => c.log("x")).join(), own.log(new Error("boom")));
for (const c of all) c.focus();
own.focus(true); own.focus();
console.log(plain.ran, own.ran, plain.children().ran, plain.children() === plain, all.map((c) => typeof c.children()).join());
const o = { a: 1, b: 2 }; own.opts(o); (own as Cmd).opts(o); plain.opts(o); console.log(o.a, o.b);
const text: string = await own.dispose(); own.dispose(); plain.dispose(); (own as Cmd).dispose();
await Promise.all(waits);
console.log(text, plain.ran, later.ran, ed.n, await plain.load(1), await own.load(1), await (own as Cmd).load(2), await plain.later(), await (own as Cmd).later());
