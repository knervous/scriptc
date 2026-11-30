// @known-defect(engine): an untyped array is a page array in the engine lane, and a sloppy write to a frozen one throws from the host's strict code (upstream-frozen-array-write-sloppy)
// @known-defect-expect: stdout: num write: TypeError
import "./frozen-array-sloppy-typed-helper.cjs";
