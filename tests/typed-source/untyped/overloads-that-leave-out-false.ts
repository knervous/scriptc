// `accept(kind: Kind, value: true): string` over an implementation that answers false, as a parser uses it.
export {};
class Parser {
  private at = 0;
  private readonly text: string;
  constructor(text: string) { this.text = text; }
  private accept(kind?: string): boolean;
  private accept(kind: string, value: true): string;
  private accept(kind: string, value?: boolean): boolean | string {
    if (kind === undefined) { this.at++; return this.at <= this.text.length; }
    const next = this.text[this.at];
    if (next !== undefined && (kind === next || kind === "0" && next >= "0" && next <= "9" || kind === "a" && next >= "a" && next <= "z")) {
      this.at++;
      return value ? next : true;
    }
    return false;
  }
  private escaped(out: string[]): boolean {
    let value: string;
    if (value = this.accept("\\", true)) {
      value = this.accept("$", true) || this.accept("\\", true) || value;
      out.push(`escaped ${value}`);
      return true;
    }
    return false;
  }
  private name(out: string[]): boolean {
    let value: string;
    const match = this.accept("$") && (value = this.accept("a", true) || this.accept("0", true));
    if (!match) return false;
    out.push(/^\d+$/.test(value!) ? `number ${Number(value!) + 1}` : `name ${value!.toUpperCase()}`);
    return true;
  }
  private any(out: string[]): boolean {
    const digit = this.accept("0", true);
    if (digit) { out.push(`digit ${digit}`); return true; }
    const letter = this.accept("a", true) || this.accept(" ", true);
    if (!letter) return this.accept(undefined) || this.accept();
    out.push(letter);
    return true;
  }
  parse(): string {
    const out: string[] = [];
    while (this.escaped(out) || this.name(out) || this.any(out)) continue;
    return out.join(", ");
  }
}
for (const text of ["\\$a", "$a$7 8", "\\x", "$", ""]) console.log(`[${new Parser(text).parse()}]`);
