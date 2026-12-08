// WeakIds (packages/intrinsics/weak.ts) on its own: lookups, replaced entries, an object in two tables, a subclass
// instance in a cycle, and which deaths are reported.
import { WeakIds } from "scriptw/weak";

declare function probeCollect(): void;

class Item {
  readonly n: number;
  constructor(n: number) { this.n = n; }
  label(): string { return "item " + this.n; }
}
class Node extends Item {
  next: Node | null = null;
  override label(): string { return "node " + this.n; }
}

const dead: string[] = [];
const a = new WeakIds<Item>((id) => { dead.push("a" + id); });
const b = new WeakIds<Item>((id) => { dead.push("b" + id); });

const kept = new Item(1), node: Item = new Node(2);
function enter(): void {
  a.set(1, kept);
  b.set(1, node);
  a.set(0, node);
  a.set(5 * 4294967296 + 3, kept);
  a.set(-0.5, kept);
  // A replaced entry's object is not reported.
  const replaced = new Item(3);
  a.set(7, replaced);
  a.set(7, kept);
  console.log(replaced.label(), a.get(7)?.label());
  // Nor is one that was gone already (natively it is, here) when its number is entered again.
  a.set(8, new Item(9));
  a.set(8, kept);
  // One object under three numbers, and a cycle of two.
  const shared = new Item(4);
  a.set(40, shared);
  a.set(41, shared);
  b.set(42, shared);
  const first = new Node(5), second = new Node(6);
  first.next = second;
  second.next = first;
  a.set(50, first);
  b.set(60, second);
  console.log(a.size, b.size, a.get(40) === b.get(42), a.get(50)?.label(), b.get(60)?.label());
}

async function main(): Promise<void> {
  enter();
  for (let i = 0; i < 600 && dead.length < 5; i++) {
    probeCollect();
    await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
    a.flush();
    b.flush();
  }
  console.log(dead.sort().join(" "), a.size, b.size);
  console.log(a.get(1) === kept, b.get(1)?.label(), a.get(-0)?.label(), a.get(5 * 4294967296 + 3) === kept, a.get(3) === undefined, a.get(-0.5) === kept, a.get(40) === undefined, a.get(8) === kept);
  // Enough entries to grow the table, entered and dropped in one turn, then the numbers entered again.
  const many: Item[] = [];
  for (let i = 0; i < 1000; i++) { many.push(new Item(i)); b.set(1000 + i, many[i]!); }
  let sum = 0;
  for (let i = 0; i < 1000; i++) sum += b.get(1000 + i)!.n;
  console.log(b.size, sum);
  try { a.set(NaN, kept); } catch (error) { console.log(error instanceof RangeError ? error.message : "?"); }
}
void main();
