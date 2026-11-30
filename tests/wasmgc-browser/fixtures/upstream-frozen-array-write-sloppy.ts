// @known-defect(engine,native,native-any): an element write or a length store on a frozen array in sloppy-mode code throws a TypeError; Node ignores it there (strict code throws)
// @known-defect-expect: stdout: write: TypeError
// From upstream scriptc's corpus (commit 084d78ce56), where it pins the fixed behavior.
import "./upstream-frozen-array-write-sloppy-helper.cjs";
