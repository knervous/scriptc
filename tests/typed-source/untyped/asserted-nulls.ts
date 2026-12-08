// `null!` and `undefined!` stored past the declared type: the slot holds it, as in Node, until something needs the value.
class Piece { readonly text: string; constructor(text: string) { this.text = text; } }
class TreeNode {
  parent: TreeNode;
  left: TreeNode;
  piece: Piece;
  size = 0;
  constructor(piece: Piece) { this.piece = piece; this.parent = this; this.left = this; }
  detach(): void { this.parent = null!; this.left = undefined!; }
}
const SENTINEL = new TreeNode(null!);
SENTINEL.parent = SENTINEL;
console.log(SENTINEL.parent === SENTINEL, SENTINEL.size, SENTINEL.piece === null, SENTINEL.piece == null, typeof SENTINEL.piece);
const node = new TreeNode(new Piece("ab"));
node.parent = SENTINEL;
console.log(node.piece.text.length, node.parent === SENTINEL, node.left === node);
node.detach();
console.log(node.parent === null, node.left === undefined, node.parent ? "held" : "gone", !node.left);
try { console.log(node.parent.size); } catch (e) { console.log(e instanceof TypeError); }
node.left = SENTINEL;
node.parent = node.left.parent;
console.log(node.parent === SENTINEL, node.left?.size, (node.parent ?? node).size);
class Handle {
  #list: number[];
  run: (n: number) => number;
  constructor(list: number[], run: (n: number) => number) { this.#list = list; this.run = run; }
  get length(): number { return this.#list.length; }
  dispose(): void { this.#list = null!; this.run = null!; }
}
const handle = new Handle([1, 2], (n) => n + 1);
console.log(handle.length, handle.run(4));
handle.dispose();
try { handle.run(1); } catch (e) { console.log(e instanceof TypeError); }
try { console.log(handle.length); } catch (e) { console.log(e instanceof TypeError); }
const other = new TreeNode(node.piece);
other.parent = SENTINEL;
other.detach();
node.parent = other.parent;
console.log(node.parent === null);
const listed: Piece[] = [null!];
listed[2] = node.piece;
console.log(listed.length, listed[0] == null, listed[2].text, listed[1] === undefined);
let calls = 0;
function next(): TreeNode { calls++; return other; }
try { console.log(next().parent.size); } catch (e) { console.log(String(e), calls); }
interface Job { piece: Piece; n: number; done?: boolean }
function start(job: Job): number { return job.piece ? job.piece.text.length : -job.n; }
const job: Job = { piece: null!, n: 2 };
console.log(start(job), start({ piece: node.piece, n: 3 }), job.piece === null);
job.piece = node.piece;
console.log(start(job), Object.keys(job).join());
