// @ts-nocheck
// A class's prototype reached through its descriptors and the like, then written: by name and by computed key, with no
// property definition anywhere in the program. Every route reaches the prototype the program runs.
export class A {
  m1() { return 1; } m2() { return 1; } m3() { return 1; } m4() { return 1; } m5() { return 1; } m6() { return 1; } m7() { return 1; } m8() { return 1; }
  keep() { return "kept"; }
}
export class B extends A { m9() { return 1; } }
function pick(x) { return x; }
const gopd = Object.getOwnPropertyDescriptor;
export function run(log) {
  const desc = Object.getOwnPropertyDescriptor(A, "prototype");
  log([desc.writable, desc.enumerable, desc.configurable, desc.value === A.prototype].join(" "));
  desc.value.m1 = function () { return 21; };
  Object.getOwnPropertyDescriptor(pick(A), "prototype").value.m2 = function () { return 22; };
  gopd(A, "prototype").value.m3 = function () { return 23; };
  Object.getOwnPropertyDescriptor(A, ["proto", "type"].join("")).value.m4 = function () { return 24; };
  Reflect.getOwnPropertyDescriptor(pick(A), "prototype").value.m5 = function () { return 25; };
  Object.getOwnPropertyDescriptors(pick(A)).prototype.value.m6 = function () { return 26; };
  Reflect.get(pick(A), "prototype")["m" + 7] = function () { return 27; };
  Object.getPrototypeOf(new A()).m8 = function () { return 28; };
  Object.getOwnPropertyDescriptor(B, "prototype").value.m9 = function () { return 29; };
  const a = new A(), b = new B();
  log([a.m1(), a.m2(), a.m3(), a.m4(), a.m5(), a.m6(), a.m7(), a.m8(), b.m9(), b.m1(), a.keep()].join(" "));
}
