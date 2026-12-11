// Object.getOwnPropertyDescriptor and getOwnPropertyNames over a JavaScript class's static members, the class reaching
// the reads as a value untyped code holds and the page's own functions doing them (esbuild's `__getOwnPropDesc`): a static
// method, getter, setter and field answer their descriptors on the class, inherited statics undefined on the subclass;
// the same descriptor defined back leaves each working.
// @native-only: compiled class values (the engine lane keeps classes on the page; a JavaScript class with a static accessor does not compile there)
import { run } from "./js-class-static-descriptors-untyped-helper.js";
run((line: string) => console.log(line));
