// A record handed to a function that untyped code holds, through a typed slot of another signature (VS Code's ObjectTreeModel
// maps its elements with `Iterable.map(elements, (treeElement) => ...)`, whose callback reaches the generic iterator untyped): the
// function gets the caller's object, as in JavaScript, also when the object is part of a cycle (a tree node and its parent).
export {};
interface TreeNode { name: string; parent: TreeNode | null; children: TreeNode[] }
const handlers: any = {};
const seen: TreeNode[] = [];
handlers.visit = (node: any, depth: any) => { seen.push(node); node.name += "!"; return node.children.length + depth; };
const visit: (node: TreeNode, depth: number) => number = handlers.visit;
const root: TreeNode = { name: "root", parent: null, children: [] };
root.children.push({ name: "leaf", parent: root, children: [] });
console.log(visit(root, 1), seen[0] === root, root.name, visit(root.children[0]!, 2), seen[1]!.parent === root);

