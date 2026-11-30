// @native-only: compiled class values cross into dynamic code (the engine lane keeps classes on the page)
// Statics a JavaScript class body never declares: written after the class and from outside it, read through static
// methods and accessors, lazily created, inherited and shadowed, through mixin chains, and reassigned static methods.
import "./js-undeclared-statics-helper.js";
