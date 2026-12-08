// A generic method of a generic class called with a missing element: its instance binds T to include undefined, and its
// signature still names the class's own type argument.
class Pair<V> {
  readonly own: V;
  constructor(own: V) { this.own = own; }
  with<T>(other: T): { own: V; other: T } { return { own: this.own, other }; }
  at(list: string[], i: number): string { const made = this.with(list[i]); return `${made.own} ${made.other}`; }
}
console.log(new Pair(4).at(["a"], 0), new Pair("x").at(["a"], 7));
