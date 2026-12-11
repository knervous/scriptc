// Object.getOwnPropertyDescriptor over a JavaScript class's prototype that untyped code reads off the class value
// (`target.prototype`, as esbuild's decorator helper does): getters, setters, a getter/setter pair and methods answer
// their descriptors, inherited members undefined, and statics theirs on the class. The same descriptor defined back
// leaves the members working through instances, and one made enumerable says so.
import { run } from "./js-class-prototype-descriptors-untyped-helper.js";
run((line: string) => console.log(line));
