// A field declared again with a narrower type and no value is the inherited field, whatever layout the two types have.
interface Model { readonly size: number; add(name: string): void }
interface NamedModel extends Model { names(): string[] }
class Flat implements Model {
  size = 0;
  add(): void { this.size++; }
}
class Named implements NamedModel {
  private readonly list: string[] = [];
  get size(): number { return this.list.length; }
  add(name: string): void { this.list.push(name); }
  names(): string[] { return this.list; }
}
interface Options { readonly title?: string }
interface MenuOptions extends Options { readonly keys: string[] }
abstract class View {
  protected readonly model: Model;
  constructor(protected options: Options) { this.model = this.create(); }
  protected abstract create(): Model;
  fill(...names: string[]): number { for (const name of names) this.model.add(name); return this.model.size; }
  get title(): string { return this.options.title ?? "none"; }
}
class FlatView extends View {
  protected create(): Model { return new Flat(); }
}
class NamedView<T extends MenuOptions> extends View {
  protected declare readonly model: NamedModel;
  constructor(protected override options: T) { super(options); }
  protected create(): NamedModel { return new Named(); }
  text(): string { return this.model.names().join() + this.options.keys.length; }
  same(): boolean { return this.model === this.model && this.model.names() === this.model.names(); }
}
const options: MenuOptions = { title: "menu", keys: ["a"] };
const flat = new FlatView({}), named = new NamedView(options);
options.keys.push("b");
console.log(flat.fill("x", "y"), flat.title, named.fill("p", "q", "r"), named.title, named.text(), named.same());
