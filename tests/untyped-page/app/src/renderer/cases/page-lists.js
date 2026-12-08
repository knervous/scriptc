// @ts-nocheck
// A list the page made: the array methods the host has none of.
const id = (v) => v;
const s = (name, f) => { try { console.log(name, JSON.stringify(f())); } catch (e) { console.log(name, "threw", String(e)); } };
const host = () => new URLSearchParams("a=2&a=3&a=1").getAll("a");
for (const [name, f] of Object.entries({ flat: (l) => l.flat(), flatMap: (l) => l.flatMap((x) => [x, 0]), sort: (l) => l.sort((a, b) => (b > a ? 1 : -1)), splice: (l) => [l.splice(0, 1), l.length], last: (l) => l.lastIndexOf("3"), findLast: (l) => l.findLast((x) => x > 1), right: (l) => l.reduceRight((a, b) => a + b, ""), with: (l) => l.with(0, 9), rev: (l) => l.toReversed(), fill: (l) => l.fill(0, 1) })) s("page " + name, () => f(id(host())));
// A list the page made as a call's arguments.
const join = function (...a) { return [this?.tag, a.length, ...a].join("-"); };
s("apply", () => [join.apply({ tag: "t" }, id(host())), Reflect.apply(join, { tag: "r" }, id(host())), join(...id(host())), id(join).apply(null, id(host()))]);
