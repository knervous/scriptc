// @world: dom-only
// structuredClone of a Map and a Set in a browser project: new collections in insertion order, their record values
// copied too. (Object.prototype.toString of a typed collection is pinned apart: typed-collection-object-tag.)
const m = new Map<string, { n: number }>([["b", { n: 2 }], ["a", { n: 1 }]]);
const mc = structuredClone(m);
mc.get("a")!.n = 10; mc.set("c", { n: 3 });
console.log(mc !== m, [...m.keys()].join(), [...mc.keys()].join(), m.get("a")!.n, mc.get("a")!.n, m.size, mc.size);
const s = new Set<number>([3, 1, 2]);
const sc = structuredClone(s);
sc.add(4); sc.delete(1);
console.log(sc !== s, [...s].join(), [...sc].join());
