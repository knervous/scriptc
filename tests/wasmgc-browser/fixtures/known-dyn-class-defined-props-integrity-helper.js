// Integrity levels of class instances whose constructor defines properties: frozen, sealed and not extensible
// instances, then writes, deletes, additions and redefinitions of the defined properties and of fields.
export class Tile {
  constructor(n) {
    this.n = n;
    Object.defineProperties(this, {
      face: { writable: true, enumerable: true, configurable: true, value: "face" },
      edge: { enumerable: true, value: "edge" },
    });
  }
}
const attempt = (f) => { try { f(); return "ok"; } catch (e) { return e instanceof TypeError ? "TypeError" : "other"; } };
const show = (d) => d === undefined ? "-" : `${d.value}/${d.writable ? "w" : ""}${d.enumerable ? "e" : ""}${d.configurable ? "c" : ""}`;
function probe(label, t) {
  return `${label}: write ${attempt(() => { t.face = "new"; })} ${t.face} | delete ${attempt(() => { delete t.face; })} ${t.face} | add ${attempt(() => { t.added = 1; })} ${t.added} | redefine ${attempt(() => Object.defineProperty(t, "face", { get() { return "g"; } }))} ${t.face} | field ${attempt(() => { t.n = 9; })} ${t.n} | ${show(Object.getOwnPropertyDescriptor(t, "face"))} ${Object.isFrozen(t)} ${Object.isSealed(t)} ${Object.isExtensible(t)}`;
}
export function run() {
  const a = new Tile(1), b = new Tile(2), c = new Tile(3);
  Object.freeze(a); Object.seal(b); Object.preventExtensions(c);
  return [probe("frozen", a), probe("sealed", b), probe("closed", c), probe("open", new Tile(4))].join("\n");
}
