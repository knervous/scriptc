// A JavaScript subclass's JSDoc-typed collection fields (`@type {Set<number>}`) replaced through an untyped receiver
// (`clone.added = new Set()` on its base's Object.assign copy). Upstream types a subclass field created before super()
// can observe it; on the WasmGC emitter that slot could not hold the untyped Set the write brought (three.js's
// UniformsGroup.clone: "expected Set at $, got object").
import { run } from "./js-subclass-collection-field-untyped-write-helper.js";
console.log(run());
