// @native-only: engine dyn's untyped arrays are the page's
// @known-defect(native, native-any): a compiled array keeps elements only, so a write at a negative or fractional index throws a TypeError where JavaScript stores a named property
// @known-defect-expect: stdout: -1 TypeError writing an array property at a negative or fractional index is not supported yet
// `a[i] = v` where `i` is no element index: JavaScript stores a property named "-1" or "0.5". The error can be caught, and
// the array is as before.
const a: number[] = [1, 2];
const at = (i: number): void => {
  try { a[i] = 9; console.log("stored", i, a.length); } catch (e) { console.log(i, (e as Error).name, (e as Error).message); }
};
at(1); at(-1); at(0.5); at(3);
console.log(a.length, a[1], a[2], a[3]);
