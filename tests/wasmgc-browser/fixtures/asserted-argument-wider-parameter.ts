// An assertion on an argument whose parameter takes the value's whole type changes nothing at run time: a matrix that
// comes as ArrayLike<number>, asserted to be number[], may be a Float32Array.
type Frozen<T> = T extends number ? T : T extends Array<infer U> ? readonly U[] : T;
class Holder {
  readonly kind: "list" | "floats" | "doubles";
  constructor(kind: "list" | "floats" | "doubles") { this.kind = kind; }
  matrix(): ArrayLike<number> {
    return this.kind === "list" ? [1, 2, 3] : this.kind === "floats" ? new Float32Array([4, 5, 6]) : new Float64Array([7, 8, 9]);
  }
}
class Sum {
  total = 0;
  static fromArray(values: Frozen<ArrayLike<number>>, offset = 0): Sum {
    const sum = new Sum();
    for (let i = offset; i < values.length; i++) sum.total += values[i]!;
    return sum;
  }
}
for (const kind of ["list", "floats", "doubles"] as const) {
  console.log(kind, Sum.fromArray(new Holder(kind).matrix() as number[]).total, Sum.fromArray((new Holder(kind).matrix() as number[]), 1).total);
}
class Box {
  readonly size: number;
  constructor(values: ArrayLike<number>) { this.size = values.length; }
}
console.log(new Box(new Holder("floats").matrix() as number[]).size);
// Where the parameter is the asserted type, an honest assertion still works.
const first = (values: number[]): number => values.slice(0, 1)[0]!;
console.log(first(new Holder("list").matrix() as number[]));
export {};
