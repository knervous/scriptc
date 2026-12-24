// @native-only: engine dyn cannot hold a class as a value (`Object.create(null)` chains and a class's bag)
// @known-defect(native,native-any): a member the page adds to its Object.prototype is not seen by compiled objects (a compiled object's default prototype answers only Object.prototype's builtin names), so `o.glint` stays undefined where JavaScript reads the page's member; the same with and without the chain caches (SCRIPTC_WASMGC_NO_ABSENT_CHAIN, SCRIPTC_WASMGC_CHAIN_GET)
// @known-defect-expect: stdout: page adds: - - - - - | new -
// Untyped reads of a key no compiled object has, at warm sites, before and after the page's Object.prototype gains it and loses it.
import { run } from "./known-dyn-page-object-prototype-added-helper.js";
const h: any = globalThis;
console.log(run({ set: (k: string, v: string) => h.auditObjectProtoSet(k, v), del: (k: string) => h.auditObjectProtoDelete(k) }));
