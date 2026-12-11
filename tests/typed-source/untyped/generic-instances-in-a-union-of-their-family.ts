// Instances of a generic class that hands its type parameters to a generic base (`class AsyncTree<I, T, F> extends
// DataTree<I, T, F>`, as Monaco's WorkbenchAsyncDataTree does), given through untyped values to a union whose arm is the family
// (`AsyncTree<any, any, any>`): each instantiation is a class of its own beside the family, and the union holds it as the family's.
export {};
class Model { name = "m"; }
class Item { line = 1; }
class List<T> { scrollTop = 0; scrollHeight = 10; items: T[] = []; }
class DataTree<I, T, F> { scrollTop = 0; scrollHeight = 30; input: I | undefined; root: T | undefined; filter: F | undefined; }
class AsyncTree<I, T, F> extends DataTree<I, T, F> {
  setInput(input: I): void { this.input = input; }
}
class RefTree extends AsyncTree<Model, Item, number> { constructor() { super(); this.scrollTop = 5; } }
class Table<T> { scrollTop = 2; scrollHeight = 2; rows: T[] = []; }
type Widget = List<any> | AsyncTree<any, any, any> | Table<any>;
function observe(widget: Widget, log: string[]): void {
  const update = (): void => { log.push(widget.scrollTop === 0 ? "top" : widget.scrollHeight - widget.scrollTop < 1 ? "bottom" : "none"); };
  update();
}
const log: string[] = [];
const trees: any[] = [new RefTree(), new AsyncTree<string, Item, boolean>(), new AsyncTree<Model, Item, number>(), new List<number>(), new Table<string>()];
for (const tree of trees) observe(tree, log);
new RefTree().setInput(new Model());
console.log(log.join());
