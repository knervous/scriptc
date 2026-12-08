// The plain-JavaScript entry of the weak intrinsic library: the engine's WeakRef and FinalizationRegistry behind the
// interface of weak.ts. scriptc never compiles this file: it compiles weak.ts.
export class WeakIds {
  #live = new Map();
  #gone = [];
  #dead;
  // An entry is its own registration: a number entered again has another entry, and the old one's death is not reported.
  #registry = new FinalizationRegistry((entry) => {
    if (this.#live.get(entry.id) !== entry) return;
    this.#live.delete(entry.id);
    this.#gone.push(entry.id);
  });
  constructor(dead) { this.#dead = dead; }
  get size() { return this.#live.size; }
  set(id, target) {
    if (id !== id) throw new RangeError("WeakIds: NaN is not an id");
    const entry = { id, ref: new WeakRef(target) };
    this.#live.set(id, entry);
    this.#registry.register(target, entry);
    this.flush();
  }
  get(id) { return this.#live.get(id)?.ref.deref(); }
  flush() {
    const dead = this.#dead;
    while (this.#gone.length > 0) {
      const id = this.#gone.pop();
      if (!this.#live.has(id)) dead(id);
    }
  }
}
