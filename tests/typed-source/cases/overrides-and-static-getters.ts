// An override that returns its own class, and a static getter that reads `this`.
class Span {
  readonly from: number;
  readonly to: number;
  constructor(from: number, to: number) { this.from = from; this.to = to; }
  flip(): Span { return new Span(this.to, this.from); }
  text(): string { return `${this.from}-${this.to}`; }
}
class Named extends Span {
  readonly name: string;
  constructor(from: number, to: number, name: string) { super(from, to); this.name = name; }
  override flip(): Named { return new Named(this.to, this.from, this.name + "'"); }
  override text(): string { return `${this.name}:${super.text()}`; }
}
const spans: Span[] = [new Span(1, 2), new Named(3, 4, "n")];
console.log(spans.map((s) => s.flip().text()).join(), new Named(5, 6, "m").flip().flip().text());

class Settings {
  static _current: string[] | undefined = undefined;
  static get current(): string[] {
    if (!this._current) throw new Error("not set");
    return this._current;
  }
}
try { console.log(Settings.current.length); } catch (e) { console.log((e as Error).message); }
Settings._current = ["a"];
Settings.current.push("b");
console.log(Settings.current.join(), Settings.current === Settings._current);
