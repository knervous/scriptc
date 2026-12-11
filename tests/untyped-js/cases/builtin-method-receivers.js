// @ts-nocheck
// A built-in prototype method run on a receiver of another class throws V8's brand-check TypeError, `Method
// WeakMap.prototype.get called on incompatible receiver <value>` with the value as V8 renders it there; and a built-in
// method is no constructor (`new`, and Reflect.construct's newTarget, which test262's isConstructor uses).
const show = (label, f) => { try { console.log(label, f()); } catch (e) { console.log(label, e.constructor.name + ": " + e.message); } };
class K {}
for (const [name, m] of [["WeakMap.get", WeakMap.prototype.get], ["WeakSet.has", WeakSet.prototype.has], ["WeakRef.deref", WeakRef.prototype.deref],
  ["Map.get", Map.prototype.get], ["Promise.then", Promise.prototype.then]]) {
  for (const [label, receiver] of [["obj", {}], ["num", 1], ["null", null], ["str", "s"], ["map", new Map()], ["arr", []], ["sym", Symbol("q")],
    ["class", new K()], ["bare", Object.create(null)]]) {
    show(name + " " + label, () => m.call(receiver, {}));
  }
  show(name + " new", () => { try { new m(); return "constructed"; } catch (e) { return e.constructor.name; } });
  show(name + " isConstructor", () => { try { Reflect.construct(function () {}, [], m); return true; } catch (e) { return false; } });
}
// A method read off an instance as a value runs as its prototype's does.
show("instance delete", () => { const m = new WeakMap(); return m.delete.call([], {}); });
show("instance add", () => { const s = new WeakSet(); return s.add.call(new Map(), {}); });
show("instance ok", () => { const m = new WeakMap(), k = {}; m.set(k, 1); const del = m.delete; return [del.call(m, k), del.length, m.set.length].join(" "); });
