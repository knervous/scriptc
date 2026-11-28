// The prototype chain of class values (constructors): a derived class's [[Prototype]] is its base class.
class A {
  static staticOfA() { return "A.static"; }
  hello() { return "a"; }
}
A.counter = 1;
class B extends A {}
class C extends B { static own() { return "C.own"; } }
class Plain {}
const t = (f) => { try { return String(f()); } catch (e) { return e.name; } };
export function run() {
  const out = [];
  out.push(Object.getPrototypeOf(B) === A, Object.getPrototypeOf(C) === B, Object.getPrototypeOf(Object.getPrototypeOf(C)) === A, Object.getPrototypeOf(A) === Function.prototype, Object.getPrototypeOf(Plain) === Function.prototype);
  out.push(Object.getPrototypeOf(A) === Object.getPrototypeOf(B), Object.getPrototypeOf(B) === Object.getPrototypeOf(C), A === Object.getPrototypeOf(C), C === Object.getPrototypeOf(B));
  out.push(B.staticOfA(), C.staticOfA(), B.counter, C.own(), typeof B.own);
  out.push(Object.getPrototypeOf(B.prototype) === A.prototype, Object.getPrototypeOf(C.prototype) === B.prototype, new C().hello());
  out.push(Reflect.getPrototypeOf(C) === B, Object.getPrototypeOf(new C()) === C.prototype);
  // Walking the constructor chain, as a metadata lookup does.
  const chain = [];
  for (let k = C; k && k !== Function.prototype; k = Object.getPrototypeOf(k)) chain.push(k.name);
  out.push(chain.join(">"));
  // setPrototypeOf on a class value to the prototype it already has is a no-op (a different one: dyn-class-value-set-prototype).
  out.push(t(() => Object.setPrototypeOf(C, B) === C), t(() => Object.setPrototypeOf(A, Function.prototype) === A), Object.getPrototypeOf(C) === B, C.staticOfA());
  // __proto__ through an untyped read (isPrototypeOf on a class value is a build-time fence, SC1090).
  const proto = (k) => k.__proto__;
  out.push(proto(B) === A, proto(C) === B, proto(A) === Function.prototype, proto(proto(C)) === A);
  return out.join("\n");
}
