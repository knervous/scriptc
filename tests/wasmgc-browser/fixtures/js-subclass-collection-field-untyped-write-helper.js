// A binding hierarchy in the shape of a WebGPU renderer's: the subclass documents its collection fields with JSDoc
// types, and its clone() replaces them through the untyped copy its base class makes.
export class Binding {
  constructor(name = "") {
    this.name = name;
  }
  clone() {
    return Object.assign(new this.constructor(), this);
  }
}

export class Group extends Binding {
  constructor(name) {
    super(name);
    /** @type {Map<number, {start: number, count: number}>} */
    this.ranges = new Map();
    /** @type {Set<number>} */
    this.added = new Set();
    /** @type {Array<number>} */
    this.order = [];
  }
  push(index) {
    if (this.added.has(index)) return false;
    this.added.add(index);
    this.order.push(index);
    this.ranges.set(index, { start: index * 4, count: 4 });
    return true;
  }
  clone() {
    const clone = super.clone();
    clone.ranges = new Map();
    clone.added = new Set();
    clone.order = [];
    return clone;
  }
}

export function run() {
  const group = new Group("lights");
  group.push(1); group.push(2); group.push(1);
  const copy = group.clone();
  copy.push(5);
  return [group.added.size, group.order.join("+"), copy.added.size, copy.order.join("+"), copy.ranges.get(5).start, copy.name].join(" ");
}
