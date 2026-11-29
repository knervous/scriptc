// @known-defect(engine,native,native-any): a JavaScript function whose return type the checker infers as number (it returns a `let` initialized with a number) checks its result against that type, so returning a value an untyped argument stored there (a string, undefined, an object, null, a boolean) throws a TypeError ("expected number at $, got string"); JavaScript returns the value.
// @known-defect-expect: stdout: threw
// A function returning a `let` that started as a number returns whatever value an untyped write last stored there.
import { holder, passOn } from "./defect-dyn-inferred-return-check-helper.js";

const box = holder();
for (const v of [3, "0.5", undefined, { valueOf() { return 7; } }, null, true]) {
  const line: string[] = [];
  try { line.push(String(passOn(v))); } catch (e) { line.push("threw " + (e as Error).name); }
  try { box.put(v); line.push(String(box.read())); } catch (e) { line.push("threw " + (e as Error).name); }
  console.log(line.join(" | "));
}
