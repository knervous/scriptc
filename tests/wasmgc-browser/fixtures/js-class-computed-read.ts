// A JavaScript class's instances read through an untyped computed key (`function read(o, k) { return o[k]; }`) and
// through an untyped `o.constructor`: the class value "constructor" answers is the class itself (identity, typeof, name,
// instanceof), and it comes back into a typed `typeof A` slot as that class (or the subclass it is).
// @not-plain-native: a class value passed to a page value (TS any) is the SC1090 TypeError there: plain native has no page form for it yet
import { A, B, ctorOf, run } from "./js-class-computed-read-helper.js";
run((line: string) => console.log(line));
const C: typeof A = ctorOf(new B());
console.log(`typed ${C === B} ${C === A} ${new C().x}`);
