// Spreading an array (or a Set) of a subclass into a base-class array:
// push, unshift, splice and toSpliced insertions and array literals copy
// the same instances, in order, and return what Node returns.

class Base {
  value: number;
  constructor(value: number) {
    this.value = value;
  }
  label(): string {
    return `b${this.value}`;
  }
}
class Child extends Base {
  extra = 2;
  label(): string {
    return `c${this.value}`;
  }
}

const kids = [new Child(1), new Child(2)];
const target: Base[] = [new Base(0)];
console.log(target.push(...kids), target.unshift(...kids));
console.log(target.map((b) => b.label()).join(","), target[0] === kids[0]);
console.log(target.unshift(...new Set([kids[1]!, kids[1]!])), target[0] === kids[1]);
const removed = target.splice(1, 2, ...kids);
console.log(removed.map((b) => b.label()).join(","), target.length);
const copied = target.toSpliced(0, 1, ...kids, ...kids);
console.log(copied.length, copied[3] === kids[1], target.length);
const literal: Base[] = [new Base(9), ...kids];
console.log(literal.map((b) => b.label()).join(","));
const self: Base[] = [new Base(5)];
self.push(...self);
console.log(self.length, self[0] === self[1]);
