// @ts-nocheck
// Reflect.defineProperty defines from a descriptor and answers whether the object took it: false where
// Object.defineProperty would throw because the object refuses the definition, a TypeError for a target that is not an
// object. Natively it used to store the descriptor itself as the property's value.
const o = [{}][0];
console.log(Reflect.defineProperty(o, "x", { value: 5, writable: false, configurable: false }), o.x);
console.log(Reflect.defineProperty(o, "x", { value: 6 }), o.x);
console.log(Reflect.defineProperty(o, "x", { value: 5 }), o.x);
console.log(JSON.stringify(Object.getOwnPropertyDescriptor(o, "x")));
console.log(Reflect.defineProperty(o, "y", { get() { return 7; }, configurable: true }), o.y);
const closed = Object.preventExtensions([{}][0]);
console.log(Reflect.defineProperty(closed, "z", { value: 1 }), "z" in closed);
try {
  Reflect.defineProperty(1, "z", { value: 1 });
} catch (e) {
  console.log(e.constructor.name, e.message);
}
