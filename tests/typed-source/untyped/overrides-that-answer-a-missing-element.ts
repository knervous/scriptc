// A method that overrides an abstract one and can answer an element past the end of a list.
abstract class Base<T> {
  items: readonly T[];
  constructor(items: readonly T[]) { this.items = items; }
  labels(): string { let all = ""; for (const item of this.items) all += `${this.label(item)} `; return all; }
  shout(item: T): string { return `${this.label(item)}!`; }
  protected abstract label(item: T): string | null;
}
const names: string[] = ["zero", "one"];
class Names { list: string[] = names; at(n: number): string { return this.list[n]; } }
const all = new Names();
class Us extends Base<number> { own(n: number): string { return n === 7 ? "seven" : all.at(n); } protected label(n: number): string | null { return n === 4 ? null : this.own(n); } }
class Uk extends Base<number> { protected label(n: number): string | null { return n === 4 ? null : "uk"; } }
class Text extends Base<{ t: string }> { protected label(item: { t: string }): string | null { return item.t; } }
for (const b of [new Us([1, 4, 7, 9]), new Uk([1, 4])]) console.log(b.labels(), b.shout(9), b.shout(4));
console.log(new Text([{ t: "a" }, { t: "b" }]).labels(), new Text([]).shout({ t: "c" }));
