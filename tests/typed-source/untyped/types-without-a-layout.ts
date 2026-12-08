// Types the compiler has no layout for, inside types it has one for.
// A type argument with overloads of its own has no layout: the values are untyped, and stay the same objects.
interface Clock { tick(): number; tick(by: number): number }
let now = 0;
const clock: Clock = { tick(by?: number) { now += by ?? 1; return now; } };
function twice<T>(value: T, use: (value: T) => number): number[] { return [use(value), use(value)]; }
console.log(twice(clock, (k) => k.tick()).join(), twice(clock, (k) => k.tick(10)).join(), now);
interface Clocks { main: Clock; all: Clock[]; byName: Map<string, Clock>; next: ((from: Clock) => Clock) | null }
const clocks: Clocks = { main: clock, all: [clock, clock], byName: new Map([["main", clock]]), next: (from) => from };
console.log(clocks.main === clocks.all[1], clocks.byName.get("main") === clock, clocks.next!(clock) === clock, clocks.all.map((k) => k.tick(5)).join());

// Types that reach each other.
interface Leaf { tree: Tree; clock: Clock; name: string }
interface Tree { leaves: Leaf[]; up: Tree | null; first(): Leaf | undefined }
const tree: Tree = { leaves: [], up: null, first() { return tree.leaves[0]; } };
tree.leaves.push({ tree, clock, name: "one" });
const child: Tree = { leaves: tree.leaves, up: tree, first: () => undefined };
child.leaves.push({ tree: child, clock, name: "two" });
console.log(tree.first()!.name, tree.leaves[1]!.tree.up === tree, tree.leaves[1]!.tree.up!.first()!.clock.tick(), tree.leaves.length);
