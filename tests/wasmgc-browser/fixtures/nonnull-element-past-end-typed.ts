// @known-defect(engine,native,native-any): `xs[i]!` past the end of an array whose element type cannot hold undefined (a class, a number or a string without experimentalUndefinedSlots) throws a catchable TypeError naming the read; JavaScript reads undefined and fails only at a later member read, call or arithmetic. Never the engine's uncatchable bounds trap: this fixture's try blocks catch it.
// @known-defect-expect: stdout: one past the end caught TypeError
class Node2 { label = "n"; }
const nodes: Node2[] = [new Node2()];
const nums = [1, 2, 3];
function last<T>(xs: T[]): T { return xs[xs.length - 1]!; }
function attempt(label: string, f: () => unknown): void {
  try { const v = f(); console.log(label, "value", v === undefined, typeof v); }
  catch (e) { console.log(label, "caught", (e as Error).name); }
}
attempt("present", () => nodes[0]!.label);
attempt("one past the end", () => nodes[1]!);
attempt("negative", () => nodes[-1]!);
attempt("empty last", () => last<Node2>([]));
attempt("empty last label", () => last<Node2>([]).label);
attempt("number past end", () => nums[3]! + 1);
console.log("after", last(nums));
