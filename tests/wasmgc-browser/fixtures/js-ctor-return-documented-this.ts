// A JS constructor's `return this.set(...)`, where set answers `this` on every path (and its JSDoc names the class): `new`
// answers the constructed instance, also when a subclass's `super()` runs that constructor.
import { tints, warm } from "./js-ctor-return-documented-this-helper.js";
console.log(tints());
console.log(warm());
