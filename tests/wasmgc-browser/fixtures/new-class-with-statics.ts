// A class constructed in place by a module's variable, with static fields: they are set before its arguments are evaluated.
const order: string[] = [];
const note = (what: string): string => { order.push(what); return what; };
const color = new class Extractor {
  private static relaxed = /(#([\da-f]{3}){1,2})/;
  private static strict = new RegExp(`^${Extractor.relaxed.source}$`, "i");
  static readonly first = note("static");
  readonly name: string;
  constructor(name: string) { this.name = name + Extractor.first; }
  extract(text: string): string { return Extractor.strict.test(text) ? text : Extractor.relaxed.exec(text)?.[0] ?? "none"; }
}(note("argument"));
console.log(color.extract("#aabbcc"), color.extract("x #abc y"), color.extract("text"), color.name, order.join());
export {};
