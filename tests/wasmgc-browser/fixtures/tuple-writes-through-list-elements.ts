// `stack[i][1] = v`: the element is a pair, or undefined past the end, where the write throws. The same for `rows[i]["n"] = v`.
class Node1 {
  left: Node1 | undefined; right: Node1 | undefined; readonly v: number;
  constructor(v: number) { this.v = v; }
  turn(): Node1 { const top = this.right!; this.right = top.left; top.left = this; return top; }
}
function rebuild(root: Node1, depth: number): Node1 {
  const stack: [number, Node1][] = [];
  let at = root;
  for (let i = 0; i < depth; i++) { stack.push([1, at]); if (!at.right) at.right = new Node1(i + 10); at = at.right; }
  for (let i = stack.length - 2; i >= 0; i--) {
    const node = stack[i][1];
    if (i % 2 === 0) stack[i][1] = node.turn();
    if (i > 0) { if (stack[i - 1][0] === 1) stack[i - 1][1].right = stack[i][1]; else stack[i - 1][1].left = stack[i][1]; }
  }
  return stack[0][1];
}
let at: Node1 | undefined = rebuild(new Node1(1), 6);
const out: number[] = [];
while (at) { out.push(at.v); at = at.right; }
console.log(out.join());
const rows: { n: number; s: string }[] = [{ n: 1, s: "a" }], pairs: [number, string][] = [[1, "a"]];
for (let i = 0; i < 2; i++) {
  try { rows[i]["n"] = 5; console.log(rows[i].n); } catch (e) { console.log((e as Error).message); }
  try { pairs[i][1] = "b"; console.log(pairs[i].join()); } catch (e) { console.log((e as Error).message); }
}
export {};
