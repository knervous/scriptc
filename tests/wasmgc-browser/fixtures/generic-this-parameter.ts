// Generic methods and functions that declare the type of their receiver (`this: Box<...>`): `this` is no argument.
class Box<T> {
  readonly value: T;
  constructor(value: T) { this.value = value; }
  map<R>(this: Box<T>, fn: (value: T) => R): Box<R> { return new Box(fn(this.value)); }
  or<U>(this: Box<T>, other: U, pick = true): T | U { return pick ? this.value : other; }
  all<U>(this: Box<T>, ...rest: U[]): string { return `${this.value}:${rest.length}`; }
}
const n = new Box(20);
console.log(n.map((v) => v + 1).value, n.map((v) => `<${v}>`).value, n.map((v) => v > 3).map((b) => (b ? "big" : "small")).value);
console.log(n.or("x"), n.or("x", false), n.all(1, 2, 3), n.all<string>());

// No receiver at all: callers may not pass one.
function first<T>(this: void, items: readonly T[], fallback: T): T { return items.length ? items[0]! : fallback; }
console.log(first([3, 4], 0), first([], "none"));
