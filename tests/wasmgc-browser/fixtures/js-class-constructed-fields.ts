// @native-only: the engine dyn model has no lowering for a compiled class instance's key list (%dyn.class.keys); the change pinned here is a native-dyn one
// Fields a JavaScript class's constructor always defines are read through untyped values without the instance's
// property-bag probe until a delete runs; presence, order and values stay exact.
import { Point, Derived, Leaky, LeakyChild, Guarded, show, bump, remove, keys, read } from "./js-class-constructed-fields-helper.js";
const p = new Point(3, 4), d = new Derived(), l = new Leaky(), c = new LeakyChild(), g = new Guarded();
for (const o of [p, d, l, c, g]) console.log(show(o));
for (const o of [p, d, l, c, g]) console.log(keys(o));
console.log(bump(p), bump(d));
console.log(read(d, "id"), read(new Derived(), "id"), read(d, "list").length);
console.log(remove(p, "y"), show(p), keys(p));
console.log(show(new Point(5, 6)), keys(new Point(7, 8)));
console.log(remove(d, "count"), show(d), keys(d), bump(d), keys(d));
