// A list spread into a literal whose elements are another instantiation of their generic class.
class Rep<T extends Rep<T>> { n: number; constructor(n: number) { this.n = n; } same(o: T): boolean { return o.n === this.n; } }
class StrRep extends Rep<StrRep> { t = "s"; }
abstract class Edit<T extends Rep<T> = Rep<any>, E extends Edit<T, E> = Edit<T, any>> {
  reps: readonly T[]; constructor(reps: readonly T[]) { this.reps = reps; }
  abstract make(r: readonly T[]): E;
  normalize(): E { return this.make(this.reps.filter((r) => r.n > 0)); }
  compose(other: E): E { const queue = [...this.normalize().reps], out: T[] = []; while (queue.length) out.push(queue.shift()!); out.push(...other.normalize().reps); return this.make(out); }
}
class StrEdit extends Edit<StrRep, StrEdit> { make(r: readonly StrRep[]): StrEdit { return new StrEdit(r); } }
const e = new StrEdit([new StrRep(1), new StrRep(0)]).compose(new StrEdit([new StrRep(5)]));
console.log(e.reps.map((r) => r.n + r.t).join());
