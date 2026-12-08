// A field declared `void` or `undefined` (a brand that makes a class nominal) is an own property that holds undefined, and
// a generic class takes `void` as its type argument: a parameter of that type may be left out.
interface Event<T> { (listener: (e: T) => unknown): { dispose(): void } }
class Emitter<T> {
  private listeners: ((e: T) => unknown)[] = [];
  last: T | undefined = undefined;
  readonly event: Event<T> = (listener) => {
    this.listeners.push(listener);
    return { dispose: () => { this.listeners = this.listeners.filter((l) => l !== listener); } };
  };
  fire(e: T): void { this.last = e; for (const listener of this.listeners) listener(e); }
}
class Match {
  static readonly none: undefined = undefined;
  _matchBrand: void = undefined;
  readonly at: number;
  constructor(at: number) { this.at = at; }
}
class Wide extends Match { _wideBrand: undefined = undefined; width = 2; }
class TextModel {
  private readonly _onDidChange: Emitter<void> = new Emitter<void>();
  readonly onDidChange: Event<void> = this._onDidChange.event;
  change(): void { this._onDidChange.fire(); }
}
class Holder<T> { readonly changed = new Emitter<T>(); tell(value: T): void { this.changed.fire(value); } }

const m = new Match(3), w = new Wide(4);
console.log(m.at, m._matchBrand, "_matchBrand" in m, Object.keys(m).join());
console.log(Object.keys(w).join(), w._wideBrand === undefined, Match.none, JSON.stringify(w));


const model = new TextModel();
let changes = 0;
const first = model.onDidChange(() => { changes++; });
model.onDidChange((e) => { console.log("changed with", e); });
model.change();
first.dispose();
model.change();
console.log(changes);

const holder = new Holder<void>(), text = new Holder<string>(), none = new Holder<undefined>();
holder.changed.event((e) => console.log("void", e === undefined));
text.changed.event((e) => console.log("string", e));
none.changed.event((e) => console.log("undefined", e));
holder.tell(); text.tell("hello"); none.tell(undefined);
console.log(holder.changed.last, text.changed.last);
