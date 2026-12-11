// Generic generators over each other's results (VS Code's ObjectTreeModel.preserveCollapseState: `Iterable.map(elements, (e) =>
// ({ ...e, children: this.preserveCollapseState(e.children) }))`, whose iterable the generic iterator steps untyped): each yielded
// record is the object the generator made, holding the caller's tree node, also when the node is part of a cycle (its parent).
export {};
interface TreeNode { name: string; parent: TreeNode | null; children: TreeNode[] }
interface TreeElement<T> { readonly element: T; readonly children?: Iterable<TreeElement<T>>; collapsed?: boolean }
function* map<T, R>(iterable: Iterable<T>, fn: (t: T, index: number) => R): Iterable<R> {
  let index = 0;
  for (const t of iterable) yield fn(t, index++);
}
class Model<T> {
  preserve(elements: Iterable<TreeElement<T>> = []): Iterable<TreeElement<T>> {
    return map(elements, (treeElement) => ({ ...treeElement, children: this.preserve(treeElement.children), collapsed: false }));
  }
}
const root: TreeNode = { name: "root", parent: null, children: [] };
const leaf: TreeNode = { name: "leaf", parent: root, children: [] };
root.children.push(leaf);
const model = new Model<TreeNode>();
const out: string[] = [];
for (const e of model.preserve(map([root, leaf], (node) => ({ element: node, children: [] as TreeElement<TreeNode>[] })))) {
  out.push(e.element.name + (e.element === root ? "=root" : "") + (e.element.parent === root ? "<root" : ""));
}
console.log(out.join(" "));
