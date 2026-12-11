// `private ids!: string[]` given to a method that tests its parameter, before the field's first assignment.
export {};
interface Model { replace(old: string[], next: string[]): string[]; name(of: Item): string }
class Item { id: string; constructor(id: string) { this.id = id; } }
class Lines implements Model {
  replace(old: string[], next: string[]): string[] {
    if (!old) old = [];
    return old.concat(next);
  }
  name(of: Item): string { return of ? of.id : "none"; }
}
class Loud extends Lines {
  override replace(old: string[], next: string[]): string[] { return old ? super.replace(old, next) : ["first"]; }
}
function label(item: Item, list: string[]): string { return `${item?.id} ${list === undefined} ${list?.length}`; }
class View {
  private ids!: string[];
  private item!: Item;
  private readonly model: Model;
  constructor(model: Model) {
    this.model = model;
    console.log(label(this.item, this.ids), this.model.name(this.item));
    this.add("a");
    this.item = new Item("one");
    this.add("b");
    console.log(label(this.item, this.ids), this.model.name(this.item));
  }
  private add(id: string): void {
    this.ids = this.model.replace(this.ids, [id]);
    console.log(this.ids.join());
  }
}
new View(new Lines());
new View(new Loud());
