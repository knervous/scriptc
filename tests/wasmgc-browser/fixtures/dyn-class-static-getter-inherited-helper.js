// A static accessor of a base class, read through a derived class.
class A { static get label() { return "A.label"; } }
class B extends A {}
export function run() { return [A.label, B.label].join(","); }
