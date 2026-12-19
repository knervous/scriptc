// The untyped half of js-private-field-unset: a class whose private fields are declared without an initializer and
// later cleared with `undefined` (a settings store closing its file watcher).
export class Store {
  #watcher;
  #handler;
  #watching = false;
  open(name) { this.#watcher = { name, closed: false, close() { this.closed = true; } }; this.#handler = () => name; this.#watching = true; }
  close() {
    if (this.#watcher) {
      this.#watcher.close();
      this.#watcher = undefined;
    }
    this.#handler = undefined;
    this.#watching = false;
  }
  state() { return `${this.#watcher === undefined ? "none" : this.#watcher.name} ${typeof this.#handler} ${this.#watching}`; }
}
