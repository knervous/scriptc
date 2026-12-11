// @ts-nocheck
// A compiled static read through an untyped reference: Node answers the member; the native build either answers it too or
// refuses with a message naming the class, the member and the remedy, never a silent undefined. An absent key reads
// undefined, and data written on the class reads back.
class Registry {
  static create() { return new Registry(); }
}
Registry.label = "registry";
const read = (key) => {
  try { return typeof Reflect.get(Registry, key, Registry); } catch (e) {
    return new RegExp(`static '${key}' of class 'Registry' read through an untyped reference .*use Registry\\.${key} where the class is named`).test(e.message) ? "function" : e.message;
  }
};
console.log(read("create"), read("missing"), Reflect.get(Registry, "label", Registry), Registry.create() instanceof Registry);
