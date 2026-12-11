// @ts-nocheck
// Object.getPrototypeOf of a function held untyped: one object for all plain functions, above it Object.prototype.
const id = (x) => x, proto = Object.getPrototypeOf;
function f() {}
const arrow = () => 1;
console.log(proto(id(f)) === proto(id(arrow)), typeof proto(id(f)), proto(proto(id(f))) === Object.prototype);
console.log(proto(id(f).bind(null)) === proto(id(f)), proto(id("x").slice) === proto(id(f)), proto(id(f)) === proto(id({})));
const link = { z: 4 }, linked = () => {};
Object.setPrototypeOf(linked, link);
console.log(proto(id(linked)) === link, id(linked).z);
