// Class fields as definitions: computed and numeric keys, fields that read earlier ones, a field over a base class's
// accessor (defined, not set), static fields and a static block.
let counter = 0;
const key = "computed" + 1;
class Base { set shadow(v) { console.log("base setter called", v); } get shadow() { return "base getter"; } }
class Item extends Base {
  id = ++counter;
  label = `item ${this.id}`;
  [key] = "c";
  shadow = "own field";
  static count = counter;
  static { Item.ready = true; }
  static 42 = "numeric";
}
const a = new Item(), b = new Item();
console.log(a.id, a.label, a.computed1, b.label, Object.keys(a).join(","), Item.count, Item.ready, Item[42]);
console.log(a.shadow, Object.getOwnPropertyDescriptor(a, "shadow").writable, "shadow" in Base.prototype);
