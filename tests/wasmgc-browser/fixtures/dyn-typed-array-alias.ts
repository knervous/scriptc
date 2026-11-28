// Typed arrays built through aliases of their constructors (`var F32 = Float32Array; new F32(16)`, as minified
// bundles write them): elements, length, instanceof and identity of the alias, the constructor's argument forms, an
// alias assigned twice, and construction before the alias's declaration has run (hoisted var, let in its TDZ).
// @native-only: compiled typed arrays constructed in untyped code
import { run } from "./dyn-typed-array-alias-helper.js";
console.log(run());
