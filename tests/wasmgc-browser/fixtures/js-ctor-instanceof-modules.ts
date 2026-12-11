// @native-any-only: a plain JavaScript program builds with --native-any (its untyped values compiled)
// `x instanceof F` for F a compiled constructor function (the ES5 class idiom) walks x's prototype chain in Wasm on the
// web host too (backend/wasmgc/emitter.ts, bytes.instanceOf): the page's own instanceof sees facades only.
import { instances } from "./js-ctor-instanceof-modules-user.js";
console.log(instances());
