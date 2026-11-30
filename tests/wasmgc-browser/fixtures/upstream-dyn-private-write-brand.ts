// @native-only: the engine lane stops earlier on this program ("Cannot add property #secret of a compiled Box instance", exit 1), a separate failure not pinned here
// @known-defect(native,native-any): writing or reading a private member (#secret) through an object whose class did not declare it succeeds in untyped code; Node throws a TypeError (the private brand check)
// @known-defect-expect: stdout: 42 1
// From upstream scriptc's corpus (commit 5d20261b2), where it pins the fixed behavior.
import "./upstream-dyn-private-write-brand-helper.js";
