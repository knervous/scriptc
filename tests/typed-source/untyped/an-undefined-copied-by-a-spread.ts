// `createNode({ element: undefined!, parent: null })` (Monaco's AsyncDataTree root): the props' element holds undefined, and
// `{ ...props, children: [] }` copies it into a record of another type, whose element then holds it too.
export {};
class Model { readonly name: string; constructor(name: string) { this.name = name; } }
class Item { readonly line: number; constructor(line: number) { this.line = line; } }
interface Node<TInput, T> {
  element: TInput | T;
  readonly parent: Node<TInput, T> | null;
  readonly children: Node<TInput, T>[];
  readonly id?: string | null;
  stale: boolean;
}
interface RequiredProps<TInput, T> extends Partial<Node<TInput, T>> {
  readonly element: TInput | T;
  readonly parent: Node<TInput, T> | null;
}
function createNode<TInput, T>(props: RequiredProps<TInput, T>): Node<TInput, T> {
  return { ...props, children: [], stale: true };
}
class Tree<TInput, T> {
  root: Node<TInput, T>;
  constructor(identity: boolean) {
    this.root = createNode<TInput, T>({ element: undefined!, parent: null });
    if (identity) this.root = { ...this.root, id: null };
  }
  setInput(input: TInput): void { this.root.element = input; }
  add(element: T): Node<TInput, T> { const node = createNode<TInput, T>({ element, parent: this.root }); this.root.children.push(node); return node; }
}
const tree = new Tree<Model, Item>(true);
console.log(tree.root.element === undefined, tree.root.children.length, tree.root.id);
tree.setInput(new Model("refs"));
const leaf = tree.add(new Item(5));
console.log((tree.root.element as Model).name, (leaf.element as Item).line, leaf.parent === tree.root, tree.root.stale);
