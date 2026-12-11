// A field that starts as Object.create(null) lacks the members its type requires: reading one answers undefined.
export {};
interface Env { readonly home: string; readonly port: number | null; list: string[] }
class Theme {
  private readonly env: Env = Object.create(null);
  private table: { [key: string]: number } = Object.create(null);
  has(): string {
    this.table["a"] = 1;
    return `${typeof this.env} ${this.env.home === undefined} ${this.env.list ? "list" : "no list"} ${Object.keys(this.table).join()}`;
  }
}
console.log(new Theme().has());
