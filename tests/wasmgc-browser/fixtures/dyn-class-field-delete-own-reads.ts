// @native-only: engine dyn cannot marshal the class value its key dispatcher reads
// A declared field of a JavaScript class instance deleted through an untyped key reads undefined everywhere
// afterwards, including in the class's own methods (`this.top`), arithmetic and string conversions, in a base class
// and a subclass; writing it again (a method, an untyped write) brings it back as a new own property, last in key order.
import { run } from "./dyn-class-field-delete-own-reads-helper.js";
run((line: string) => console.log(line));
