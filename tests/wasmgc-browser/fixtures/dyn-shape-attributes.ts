// @hits(native,native-any): ^\$shape\.reflag$
// Accessors and non-default attributes on untyped objects that share shapes: per-object getter closures behind one
// read site, definitions and attribute changes on objects whose shape a site has cached, deletes, prototype-chain
// accessors, and enumeration order after each change.
import { accessors, definitions, deletes, protoChain, order, absent } from "./dyn-shape-attributes-helper.js";
console.log(accessors());
console.log(definitions());
console.log(deletes());
console.log(protoChain());
console.log(order());
console.log(absent());
