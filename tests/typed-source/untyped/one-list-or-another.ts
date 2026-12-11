// `this.around = config.around || this.auto` with lists of two types.
export {};
interface Pair { open: string; close: string }
class Cond { readonly open: string; readonly close: string; private readonly _not: number; constructor(s: Pair) { this.open = s.open; this.close = s.close; this._not = 0; } isOk(t: number): boolean { return t === this._not; } }
interface Config { autoClosingPairs?: Pair[]; surroundingPairs?: Pair[]; brackets?: [string, string][] }
class Support {
  private readonly _auto: Cond[];
  private readonly _around: Pair[];
  constructor(config: Config) {
    if (config.autoClosingPairs) { this._auto = config.autoClosingPairs.map(el => new Cond(el)); }
    else if (config.brackets) { this._auto = config.brackets.map(b => new Cond({ open: b[0], close: b[1] })); }
    else { this._auto = []; }
    this._around = config.surroundingPairs || this._auto;
  }
  around(): Pair[] { return this._around; }
  auto(): Cond[] { return this._auto; }
}
for (const c of [{}, { autoClosingPairs: [{ open: '(', close: ')' }] }, { brackets: [['{', '}']] as [string, string][] }, { surroundingPairs: [{ open: '<', close: '>' }] }] as Config[]) {
  const s = new Support(c); console.log(s.around().map(p => p.open + p.close).join(), s.auto().length);
}
