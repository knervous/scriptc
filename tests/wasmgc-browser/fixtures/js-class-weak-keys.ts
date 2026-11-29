// @native-only: compiled WeakMap and WeakSet objects exist in the native object model (the engine lane keeps the page's)
// Weak collections keyed by JavaScript class instances: a memo table and a seen-set over a small hierarchy, entries
// across two maps and a set, overwrite and delete, own properties added and removed around the entries, every own-key
// view of a key after it has entries, an iterable constructor, and many keys at once.
import { Shape, Rect, Square, Bare, Late, Oops, memo, drop, has, seen, tally, described, expand, shrink, many } from "./js-class-weak-keys-helper.js";
const objs: object[] = [new Shape(1), new Rect(2, 3, 4), new Square(3, 5), new Bare(), new Late().init(9), new Oops("bad")];
console.log(objs.map((o) => described(o)).join("\n"));
console.log(objs.map((o) => memo(o)).join(" "), objs.map((o) => memo(o)).join(" "));
console.log(objs.map((o) => described(o)).join("\n"));
const wm = new WeakMap<object, number>(), other = new WeakMap<object, string>(), ws = seen() as WeakSet<object>;
objs.forEach((o, i) => { wm.set(o, i); other.set(o, "#" + i); });
console.log(objs.map((o) => `${wm.get(o)}/${other.get(o)}/${wm.has(o)}/${tally(ws, o)}/${tally(ws, o)}`).join(" "));
objs.forEach((o, i) => wm.set(o, i * 10));
objs.forEach((o, i) => expand(o, i));
console.log(objs.map((o) => `${wm.get(o)}/${has(o)}`).join(" "), objs.map((o) => memo(o)).join(" "));
console.log(objs.map((o) => described(o)).join("\n"));
objs.forEach((o, i) => { if (i % 2 === 0) { wm.delete(o); drop(o); } shrink(o); });
console.log(objs.map((o) => `${wm.has(o) ? 1 : 0}${has(o) ? 1 : 0}${other.has(o) ? 1 : 0}${ws.has(o) ? 1 : 0}`).join(" "), objs.map((o) => memo(o)).join(" "));
console.log(objs.map((o) => described(o)).join("\n"));
const fromList = new WeakMap<object, number>([[objs[0]!, 1], [objs[2]!, 2], [objs[5]!, 3]]);
console.log(fromList.get(objs[0]!), fromList.get(objs[1]!), fromList.get(objs[2]!), fromList.get(objs[5]!), wm.get(new Shape(0)), new WeakSet([objs[3]!]).has(objs[3]!));
console.log(many(300));
console.log(JSON.stringify(objs.slice(0, 5)));
