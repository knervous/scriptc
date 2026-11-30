// @native-only: engine dyn cannot marshal the class value its key dispatcher reads
// Reflection over JavaScript class instances whose untyped fields last received numbers the compiler held unboxed:
// Object.keys, entries, for-in, hasOwnProperty, getOwnPropertyDescriptor, a field deleted through an untyped key and
// created again, Object.assign in both directions, spread, JSON, and subclasses that add their own such fields all see
// the values JavaScript sees.
import { Span, Slab, reflect } from "./dyn-class-number-shadow-reflection-helper.js";
const s = new Span(0, 0);
s.place(1.5, -2);
const t = new Slab(0, 0, 0);
t.place(4, 5);
t.lift(0.25);
reflect(s, t, (line: string) => console.log(line));
