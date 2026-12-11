// A class that implements an interface is also each interface that one extends. Untyped code hands the instances back
// (an `any` result), and the program reads them as the base interface: its getter and method answer from the instance.
export {};

class Address {
  path: string;
  constructor(path: string) { this.path = path; }
  toString(): string { return "file://" + this.path; }
}
interface Versioned { readonly version: number }
interface Source extends Versioned { readonly address: Address; text(): string }
interface Document extends Source { lineCount(): number }

class Mirror implements Document {
  private readonly _address: Address;
  private readonly _lines: string[];
  version = 7;
  constructor(path: string, lines: string[]) { this._address = new Address(path); this._lines = lines; }
  get address(): Address { return this._address; }
  text(): string { return this._lines.join("\n"); }
  lineCount(): number { return this._lines.length; }
}

class Store {
  private readonly _byPath: { [path: string]: Mirror } = Object.create(null);
  add(path: string, lines: string[]): void { this._byPath[path] = new Mirror(path, lines); }
  all(): Document[] { return Object.keys(this._byPath).map((key) => this._byPath[key]); }
}

const store: any = new Store();
store.add("/a", ["x", "y"]);
store.add("/b", ["z"]);
const sources: Source[] = store.all();
for (const source of sources) console.log(source.address.toString(), source.version, JSON.stringify(source.text()));
const versioned: Versioned = store.all()[1];
console.log(versioned.version, versioned === store.all()[1]);
const first = sources[0]!;
console.log(first === store.all()[0], first instanceof Mirror);
