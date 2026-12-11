// a type argument's function takes fewer arguments than the constraint's
interface Filters<T> { update(value: T): void }
class State<T extends { update: (value: T) => void } = { update: () => {} }> {
  private filters: T | null = null;
  change(next: { filters?: T }): void { if (typeof next.filters !== "undefined") { if (this.filters) this.filters.update(next.filters); else this.filters = next.filters; } }
  get(): T | null { return this.filters; }
}
let updates = 0;
const state = new State();
state.change({}); state.change({ filters: { update: () => { updates++; return {}; } } }); state.change({ filters: { update: () => ({}) } });
console.log(updates, state.get() !== null);
class Sum implements Filters<Sum> { n = 1; update(v: Sum): void { this.n += v.n; } }
const sums = new State<Sum>(); sums.change({ filters: new Sum() }); sums.change({ filters: new Sum() });
console.log(sums.get()!.n);
export {};
