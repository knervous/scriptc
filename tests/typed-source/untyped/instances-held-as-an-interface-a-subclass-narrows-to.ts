// A generic class that generic code makes (`new ObjectTreeModel(user, options)` in VS Code's ObjectTree.createModel, typed as the
// base's `ITreeModel`) implements a generic interface (`IObjectTreeModel<T, F>`) that no expression shows it flowing into: the
// subclass narrows the field that holds it (`protected declare model: IObjectTreeModel<T, F>`) and calls the interface's own method.
export {};
interface Model<T> { readonly size: number; get(index: number): T }
interface ObjectModel<T> extends Model<T> { setChildren(items: readonly T[]): void }
class ObjectModelImpl<T> implements ObjectModel<T> {
  private items: T[] = [];
  readonly user: string;
  constructor(user: string) { this.user = user; }
  get size(): number { return this.items.length; }
  get(index: number): T { return this.items[index]!; }
  setChildren(items: readonly T[]): void { this.items = [...items]; }
}
abstract class AbstractTree<T> {
  protected model: Model<T>;
  constructor(user: string) { this.model = this.createModel(user); }
  protected abstract createModel(user: string): Model<T>;
  get size(): number { return this.model.size; }
  first(): T { return this.model.get(0); }
}
class ObjectTree<T> extends AbstractTree<T> {
  protected declare model: ObjectModel<T>;
  protected createModel(user: string): Model<T> { return new ObjectModelImpl<T>(user); }
  setChildren(items: readonly T[]): void { this.model.setChildren(items); }
}
const words = new ObjectTree<string>("words");
words.setChildren(["a", "b"]);
const numbers = new ObjectTree<number>("numbers");
numbers.setChildren([3, 4, 5]);
console.log(words.size, words.first(), numbers.size, numbers.first());
