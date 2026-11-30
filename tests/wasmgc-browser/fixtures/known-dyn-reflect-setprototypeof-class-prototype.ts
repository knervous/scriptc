// @native-only: engine dyn cannot compile the class's static-property lookup (dyn.classIs)
// @known-defect(native,native-any): Reflect.setPrototypeOf on a JavaScript class's prototype answers true but changes nothing: an instance does not read names through the new prototype, and Object.getPrototypeOf does not return it; Object.setPrototypeOf does both.
// @known-defect-expect: stdout: true undefined false
// Reflect.setPrototypeOf on a JavaScript class's prototype, then reads on an instance.
import { run } from "./known-dyn-reflect-setprototypeof-class-prototype-helper.js";
console.log(run());
