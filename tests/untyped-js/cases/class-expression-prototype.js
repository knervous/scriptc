// @ts-nocheck
// A class expression held in a binding, with data written on the class after its body: its [[Prototype]] is the class it
// extends, whichever way it is read (the binding's value was boxed before the class's own table existed).
class Base { static greet() { return "base greet"; } }
const Plain = class Plain extends Base {};
Plain.block = "b";
const Anonymous = class extends Base { static hi() { return "hi"; } };
Anonymous.block = "b";
const Named = class Named extends Base { static hi() { return "hi"; } };
Named.block = "b";
class Declared extends Base { static hi() { return "hi"; } }
Declared.block = "b";
const held = [Plain, Anonymous, Named, Declared];
console.log(held.map((C) => Object.getPrototypeOf(C) === Base).join(), held.map((C) => Object.getPrototypeOf(C).name).join());
console.log(held.map((C) => C.block + (C.prototype instanceof Base)).join(), Base.isPrototypeOf(Named), Named.hi());
