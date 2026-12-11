// `let last: List = this; while (last.kind === Kind.List) last = last.child(n) as List`: the loop ends at a node that is no list.
export {};
const Kind = { Text: 0, List: 1 } as const;
abstract class Base { abstract reusable(deep: number): boolean; }
class Text extends Base {
  get kind(): 0 { return Kind.Text; }
  readonly text: string;
  constructor(text: string) { super(); this.text = text; }
  reusable(deep: number): boolean { return this.text.length > deep; }
}
class List extends Base {
  get kind(): 1 { return Kind.List; }
  readonly children: Node[];
  constructor(children: Node[]) { super(); this.children = children; }
  child(i: number): Node | null { return this.children[i] ?? null; }
  reusable(deep: number): boolean {
    let last: List = this, steps = 0;
    while (last.kind === Kind.List) {
      const { length } = last.children;
      if (length === 0) return false;
      last = last.child(length - 1) as List;
      steps++;
    }
    return last.reusable(deep + steps);
  }
}
type Node = Text | List;
const list = (...children: Node[]) => new List(children);
console.log(list(new Text("a"), list(new Text("long"))).reusable(1), list(list(new Text("a"))).reusable(0), list().reusable(0), list(new Text("ab")).reusable(0));
