// @ts-nocheck
// The built-in constructors read as values and their prototypes: FinalizationRegistry and WeakRef are the runtime's own
// constructors on a native page (no page global to read), each prototype answers `constructor` and its methods with
// Node's descriptors and lengths, an accessor read on the prototype itself throws Node's incompatible-receiver
// TypeError, and String/Number/Boolean have their prototype objects. (test262 reads these through propertyHelper.js.)
const d = (o, k) => {
  const x = Object.getOwnPropertyDescriptor(o, k);
  return x === undefined ? "undefined" : [typeof x.value, x.writable, x.enumerable, x.configurable].join("/");
};
const show = (label, f) => { try { console.log(label, f()); } catch (e) { console.log(label, "threw", e.constructor.name, e.message); } };
for (const [name, C] of [["FinalizationRegistry", FinalizationRegistry], ["WeakRef", WeakRef], ["WeakMap", WeakMap], ["WeakSet", WeakSet],
  ["Map", Map], ["Promise", Promise], ["String", String], ["Number", Number], ["Boolean", Boolean]]) {
  show(name, () => [typeof C.prototype, d(C, "name"), d(C, "length"), d(C, "prototype"), d(C.prototype, "constructor"), C.prototype.constructor === C].join(" "));
}
show("methods", () => [d(Map.prototype, "get"), Map.prototype.get.length, Map.prototype.set.length, Promise.prototype.then.length,
  FinalizationRegistry.prototype.register.length, typeof WeakRef.prototype.deref, d(WeakRef.prototype, "deref"), d(Map.prototype, "nope")].join(" "));
show("call", () => { const m = new Map([[1, "one"]]); return Map.prototype.get.call(m, 1) + " " + WeakRef.prototype.deref.call(new WeakRef(m)).size; });
show("accessor", () => Map.prototype.size);
show("string", () => [String.prototype.charAt.call("abc", 1), d(String.prototype, "charAt"), typeof Number.prototype.toFixed].join(" "));
