// A generic call whose type arguments TypeScript infers as `never` (VS Code's AsyncDataTree builds its root with
// `createAsyncDataTreeNode({ element: undefined!, parent: null, ... })`, a `createAsyncDataTreeNode<never, never>`): the node it
// makes holds the tree's input and children later, through code that does not see its type.
export {};
interface DataNode<TInput, T> { element: TInput | T; readonly parent: DataNode<TInput, T> | null; readonly children: DataNode<TInput, T>[]; stale: boolean }
interface RequiredProps<TInput, T> extends Partial<DataNode<TInput, T>> { readonly element: TInput | T; readonly parent: DataNode<TInput, T> | null }
function createNode<TInput, T>(props: RequiredProps<TInput, T>): DataNode<TInput, T> {
  return { ...props, children: [], stale: true };
}
class Model { readonly name = "model"; }
class Ref { readonly line: number; constructor(line: number) { this.line = line; } }
const root = createNode({ element: undefined!, parent: null });
const untyped: any = root;
untyped.element = new Model();
untyped.children.push(createNode<Model, Ref>({ element: new Ref(5), parent: null }));
const names = (node: any): string => (node.element instanceof Model ? node.element.name : node.element instanceof Ref ? "ref " + node.element.line : String(node.element));
console.log(names(root), root.children.length, names(root.children[0]), root.stale);
