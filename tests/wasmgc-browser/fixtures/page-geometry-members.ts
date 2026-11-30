// Geometry and layout members (DOMMatrix components, element sizes, computed-style reads) read by untyped code take a
// named host import on a page receiver and the compiled path on a compiled one: the values, getters (each read runs
// the getter), absent and odd-typed members, a method with an argument, and a missing method (a TypeError) as in JS.
import { compiled, missing, read } from "./page-geometry-members-helper.js";
// @native-only: untyped code over page values is native dyn here; the engine lane stops earlier, at `.map(String)` over the returned array
const g = ((globalThis as Record<string, unknown>)["auditGeometry"] as () => unknown)();
console.log(read(g).map(String).join(" "));
console.log(missing(g), compiled().map(String).join(" "));
