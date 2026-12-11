// Classes read and called from untyped code. A project-gen run (pgo/js-pgo-class-guards.train.mjs) saw only Leaf objects
// at describe's and bump's accesses, and Leaf or Branch at weigh's.
export class Base {
  constructor(id) { this.id = id; this.version = 0; }
  get label() { return "base" + this.id; }
  kind() { return "base"; }
}
export class Leaf extends Base {
  constructor(id, weight) { super(id); this.weight = weight; }
  kind() { return "leaf"; }
}
export class Branch extends Base {
  constructor(id, children) { super(id); this.children = children; this.weight = 0; }
  kind() { return "branch"; }
  get label() { return "branch" + this.id; }
}
export class Lookalike {
  constructor(id) { this.id = id; this.version = 9; this.weight = 3; }
  get label() { return "look" + this.id; }
  kind() { return "lookalike"; }
}
export function describe(x) { return x.kind() + ":" + x.label + ":" + x.id + ":" + x.version + ":" + x.weight; }
export function bump(x, by) { x.version = x.version + by; x.weight = x.weight * 2; return x.version; }
export function weigh(list) { let w = 0; for (let i = 0; i < list.length; i++) w += list[i].weight; return w; }
