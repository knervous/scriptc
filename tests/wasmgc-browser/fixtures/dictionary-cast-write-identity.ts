// @known-defect(native,native-any): a write through `unknown as Record<string, number>` lands on the checked copy the cast builds, not on the object the unknown holds; JavaScript's cast is the same object (the engine lane keeps it). experimentalCastWriteThrough (SCRIPTC_WASMGC_CAST_WRITE_THROUGH=1) makes the cast a view (dictionary-cast-write-through), opt-in while it is measured
// @known-defect-expect: stdout: write 10
function doubled(target: unknown, key: string, by: number): void {
  const record = target as Record<string, number>;
  record[key] = record[key]! + by;
}
const counter: unknown = { hits: 10 };
doubled(counter, "hits", 5);
console.log("write", (counter as Record<string, number>).hits);
function set(target: unknown): void {
  (target as Record<string, number>)["x"] = 3;
}
const o: unknown = {};
set(o);
console.log(JSON.stringify(o));
