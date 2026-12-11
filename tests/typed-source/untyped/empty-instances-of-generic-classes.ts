// Instances of a generic class made with any or never go where another type argument is expected: the class is one for all.
class Set0<T> { items: T[]; size: number; constructor(items: T[]) { this.items = items; this.size = items.length; }
  static cache = new Array<Set0<any>>(4); static empty = new Set0<any>([]); static getEmpty<T>(): Set0<T> { return this.empty; } static make(n: number) { return new this([n]); }
  add(v: T): Set0<T> { return new Set0<T>([...this.items, v]); } first(): T | undefined { return this.items[0]; } get last(): T { return this.items[this.items.length - 1]; } equals(o: Set0<T>): boolean { return this === o || this.size === o.size; } }
const n = Set0.getEmpty<number>().add(4).add(5), s = Set0.getEmpty<string>().add("a");
console.log(n.first()! + 1, n.last * 2, n.items.map((x) => x + 1).join(), s.first()!.toUpperCase(), s.last.length, n.equals(Set0.getEmpty()), Set0.getEmpty<string>() === Set0.empty, Set0.make(3).last);
let ids = Set0.getEmpty(); ids = ids.add(1); function take(v: Set0<number>): number { let sum = 0; for (const x of v.items) sum += x; return sum; } console.log(take(ids as Set0<number>), take(n));
class It<T> { static readonly none = new It<never>((_c) => { }); each: (c: (v: T) => boolean) => void; constructor(each: (c: (v: T) => boolean) => void) { this.each = each; }
  all(): T[] { const r: T[] = []; this.each((v) => { r.push(v); return true; }); return r; } map<U>(f: (v: T) => U): It<U> { return new It<U>((c) => this.each((v) => c(f(v)))); } }
interface P { id: number } function pick(b: boolean): It<P> { return b ? new It<P>((c) => { c({ id: 7 }); }) : It.none; }
console.log(pick(true).all()[0].id, pick(false).all().length, pick(true).map((p) => p.id + 1).all()[0] * 2);
