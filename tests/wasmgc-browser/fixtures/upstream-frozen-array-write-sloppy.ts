// @known-defect(engine): in the engine lane an untyped array is a page array, and an element write or a length store on a frozen one in sloppy-mode code throws a TypeError from the host's strict code; Node ignores it there (the native lanes do)
// @known-defect-expect: stdout: write: TypeError
// From upstream scriptc's corpus (commit 084d78ce56), where it pins the fixed behavior.
import "./upstream-frozen-array-write-sloppy-helper.cjs";
