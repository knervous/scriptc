// A record of one generic interface that generic code hands on where another is expected (VS Code's TreeNodeList passes its
// `ITreeNodeListOptions<T, F, R>` to List's constructor as an `IListOptions<ITreeNode<T, F>>`), and that comes back to an
// override typed by the first (`createMouseController(options)` reads `options.tree`): it is the same object, with its own fields.
export {};
interface TreeNode<T> { readonly element: T; readonly depth: number }
interface ListOptions<T> { readonly multiple?: boolean; readonly label?: (element: T) => string }
interface NodeListOptions<T> extends ListOptions<TreeNode<T>> { readonly tree: Tree<T>; readonly sticky: () => string }
class List<T> {
  readonly controller: string;
  private readonly options: ListOptions<T>;
  constructor(options: ListOptions<T>) {
    this.options = options;
    this.controller = this.createController(options);
  }
  protected createController(options: ListOptions<T>): string { return "list " + (options.multiple ?? false); }
  describe(element: T): string { return this.options.label ? this.options.label(element) : String(element); }
  sameOptions(options: ListOptions<T>): boolean { return this.options === options; }
}
class NodeList<T> extends List<TreeNode<T>> {
  constructor(options: NodeListOptions<T>) { super(options); }
  protected override createController(options: NodeListOptions<T>): string {
    return "tree " + options.tree.name + " " + options.sticky() + " " + (options.multiple ?? false);
  }
}
class Tree<T> {
  readonly name: string;
  readonly options: NodeListOptions<T>;
  readonly view: NodeList<T>;
  constructor(name: string, options: ListOptions<TreeNode<T>>) {
    this.name = name;
    this.options = { ...options, tree: this, sticky: () => this.name + "!" };
    this.view = new NodeList<T>(this.options);
  }
}
const words = new Tree<string>("words", { multiple: true, label: (node) => node.element + "@" + node.depth });
console.log(words.view.controller, words.view.describe({ element: "a", depth: 2 }), words.view.sameOptions(words.options));
const numbers = new Tree<number>("numbers", {});
console.log(numbers.view.controller, numbers.view.describe({ element: 7, depth: 1 }), numbers.view.sameOptions(numbers.options));
