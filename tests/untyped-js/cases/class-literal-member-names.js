// @ts-nocheck
// Class members named by literals (`get 0b10()`, `get 'str'()`, `1e3()`) are the properties JavaScript names them by:
// a numeric literal's canonical string ("2", "1000", "0.1", "1e-7"), a string literal's value. Element reads and writes
// on the prototype reach them (test262 language/statements/class/accessor-name-inst).
let set;
class C {
  get 0b10() { return "binary"; }
  set 0b10(v) { set = "binary " + v; }
  get 0o10() { return "octal"; }
  get 1e3() { return "exponent"; }
  get .1() { return "leading decimal"; }
  get 0.0000001() { return "non-canonical"; }
  get 'single'() { return "single quote"; }
  get "dou\x62le"() { return "escaped"; }
  get ''() { return "empty"; }
  1.5() { return "method"; }
  static get 0x10() { return "static hex"; }
}
console.log(C.prototype["2"], C.prototype["8"], C.prototype["1000"], C.prototype["0.1"], C.prototype["1e-7"]);
console.log(C.prototype["single"], C.prototype["double"], C.prototype[""], C.prototype["1.5"](), C["16"]);
C.prototype["2"] = "value";
console.log(set, Object.getOwnPropertyNames(C.prototype).join(","));
const c = new C();
console.log(c[2], c[1e3], c["0.1"], c[1.5]());
