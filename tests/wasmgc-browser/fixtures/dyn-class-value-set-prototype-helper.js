// Changing a compiled class value's [[Prototype]]: refused, and the chain stays as declared.
class A { static who() { return "A.static"; } }
class B extends A { static who() { return "B.static"; } }
class C extends B {}
const t = (f) => { try { return String(f()); } catch (e) { return `${e.name} ${e.message}`; } };
export function run() {
  return [t(() => Object.setPrototypeOf(C, A)), Object.getPrototypeOf(C) === B, C.who()].join("\n");
}
