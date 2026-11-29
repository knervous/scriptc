// @native-only: engine dyn has no Object.create over an untyped prototype
// Untyped accessor reads and writes on objects that literals build (`{ get level() {…}, set level(v) {…} }`): when the
// program's literals define one closure function as a key's getter or setter, a site whose cache holds that accessor
// calls it directly behind a check that the accessor is that function's closure. Repeated reads and writes, an accessor
// redefined with another function, an accessor turned into a data property, a read of a setter-only one, inherited accessors, `this` and throws behave as JavaScript's.
import { becameData, dialOf, inherited, readMany, redefined, setterOnly, throwing, writeMany } from "./dyn-literal-accessor-calls-helper.js";

const a: any = dialOf(2);
console.log(readMany(a, 3), a.reads, writeMany(a, 4), a.level, a.owner);
console.log(redefined(dialOf(1)), readMany(a, 1));
console.log(becameData(dialOf(1)));
console.log(setterOnly(dialOf(1)));
console.log(inherited(dialOf(5)));
console.log(throwing(dialOf(0)));
const b: any = dialOf(4);
b.level = -3;
console.log(b.level, writeMany(b, 2), readMany(b, 2), b.reads);
