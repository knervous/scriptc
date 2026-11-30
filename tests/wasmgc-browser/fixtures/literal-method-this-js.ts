// `this` in object-literal methods of untyped JavaScript: reads, writes, nested method calls, call/apply/bind on an extracted method, an arrow capturing `this`, a nested literal's own `this`, and a plain call of an extracted method (strict: a TypeError).
import { run } from "./literal-method-this-helper.js";
console.log(run());
