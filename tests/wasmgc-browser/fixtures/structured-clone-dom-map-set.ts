// @world: dom-only
// @known-defect(engine,native,native-any): a typed Map or Set has no typed deep clone: engine dyn's clone does not come back as the compiled Map, and the native lanes hand the dyn clone a compiled Map whose members it reads as functions
// @known-defect-expect(engine): run: exit:1 value from JavaScript is not the expected compiled object
// @known-defect-expect(native,native-any): run: exit:1 () => undefined could not be cloned
// structuredClone of a Map and a Set in a browser project: new collections in insertion order, their record values
// copied too.
const tag = (v: unknown): string => Object.prototype.toString.call(v);
const m = new Map<string, { n: number }>([["b", { n: 2 }], ["a", { n: 1 }]]);
const mc = structuredClone(m);
mc.get("a")!.n = 10; mc.set("c", { n: 3 });
console.log(tag(mc), mc !== m, [...m.keys()].join(), [...mc.keys()].join(), m.get("a")!.n, mc.get("a")!.n, m.size, mc.size);
const s = new Set<number>([3, 1, 2]);
const sc = structuredClone(s);
sc.add(4); sc.delete(1);
console.log(tag(sc), [...s].join(), [...sc].join());
