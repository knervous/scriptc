// @known-defect(engine): the engine lane writes a private member of a compiled class instance reached through an untyped receiver as a page property, which the compiled instance refuses; the native lanes check the brand (private-brand-untyped.ts)
// @known-defect-expect: run: exit:1 Cannot add property #secret of a compiled Box instance
// From upstream scriptc's corpus (commit 5d20261b2), where it pins the fixed behavior.
import "./upstream-dyn-private-write-brand-helper.js";
