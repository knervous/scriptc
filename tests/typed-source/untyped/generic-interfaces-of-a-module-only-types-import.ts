// Generic interfaces of a module that the program imports only for types (VS Code's ISpliceable in base/common/sequence.ts), which
// generic code fills with instances of its generic classes (`new CombinedSpliceable([new TraitSpliceable(...), ..., this.view])` in
// the List widget): their methods are called through the interfaces.
import type { Spliceable, View } from "./types-only-helper/sequence.ts";
class Combined<T> implements Spliceable<T> {
  private readonly parts: Spliceable<T>[];
  constructor(parts: Spliceable<T>[]) { this.parts = parts; }
  splice(start: number, deleteCount: number, elements: T[]): void { this.parts.forEach((s) => s.splice(start, deleteCount, elements)); }
}
class Trait implements Spliceable<boolean> {
  readonly name: string;
  readonly marks: boolean[] = [];
  constructor(name: string) { this.name = name; }
  splice(start: number, deleteCount: number, elements: boolean[]): void { this.marks.splice(start, deleteCount, ...elements); }
}
class ListView<T> implements View<T> {
  readonly items: T[] = [];
  get length(): number { return this.items.length; }
  element(index: number): T { return this.items[index]!; }
  splice(start: number, deleteCount: number, elements: readonly T[]): void { this.items.splice(start, deleteCount, ...elements); }
}
class TraitSpliceable<T> implements Spliceable<T> {
  private readonly trait: Trait;
  private readonly view: View<T>;
  constructor(trait: Trait, view: View<T>) { this.trait = trait; this.view = view; }
  splice(start: number, deleteCount: number, elements: T[]): void {
    this.trait.splice(start, deleteCount, elements.map((e) => String(e).length > 1 && this.view.length >= 0));
  }
}
class List<T> {
  private readonly focus = new Trait("focus");
  private readonly selection = new Trait("selection");
  private readonly view: View<T> = new ListView<T>();
  private readonly spliceable: Spliceable<T>;
  constructor() {
    this.spliceable = new Combined([new TraitSpliceable(this.focus, this.view), new TraitSpliceable(this.selection, this.view), this.view]);
  }
  splice(start: number, deleteCount: number, elements: readonly T[] = []): void { this.spliceable.splice(start, deleteCount, elements); }
  report(): string { return this.view.length + " " + this.focus.marks.join() + " / " + this.selection.marks.join(); }
}
const list = new List<string>();
list.splice(0, 0, ["a", "bb", "ccc"]);
list.splice(1, 1);
console.log(list.report());
const nums = new List<number>();
nums.splice(0, 0, [1, 22]);
console.log(nums.report());
