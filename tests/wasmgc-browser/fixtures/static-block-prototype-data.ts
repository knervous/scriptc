// @native-only: prototype data read through instances (engine dyn answers undefined: w9-class-proto-data-in)
// `this.prototype.x = ...` in a static block writes the class's prototype once the class is defined: every instance,
// and a subclass's, reads it, and it is not an own property.
import { Vec, Vec3, created, flags, kind, prototypeFlag } from "./static-block-prototype-data-helper.js";
const sum = new Vec(2).add(new Vec(3));
const deep = new Vec3(1, 4);
console.log(sum.x, flags(sum));
console.log(deep.x, flags(deep));
console.log(prototypeFlag(), created());
console.log(kind(sum), kind(deep), kind({ isVec: false }));
