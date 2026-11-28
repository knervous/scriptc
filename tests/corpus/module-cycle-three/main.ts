// A three-module cycle entered at alpha: gamma's body runs first, then
// beta's, then alpha's. Each top level reads what has run and probes
// what has not; a failing read inside a try keeps the program going.
import { alpha, alphaName } from "./alpha.ts";
import { gammaTotal } from "./gamma.ts";
console.log("main", alpha(), alphaName, gammaTotal());
