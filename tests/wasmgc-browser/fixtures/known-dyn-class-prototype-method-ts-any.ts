// @native-only: the engine lane loses class prototype data (dyn-class-prototype-data-engine)
// @known-defect(native): without native-any, TypeScript `any` holds a compiled JavaScript class instance as its page facade, which has the class body's methods but not the functions and data later assigned to the class prototype (`C.prototype.m = function`), so `(d as any).reset()` throws "is not a function" and `.unit` reads undefined; JavaScript finds them on the prototype.
// @known-defect-expect: stdout: reset threw TypeError
// Methods and data assigned to a JavaScript class's prototype, reached from TypeScript through `any`.
import { Dial, make } from "./known-dyn-class-prototype-method-ts-any-helper.js";
const dials: any[] = [new Dial(3), make(5)];
for (const d of dials) {
  console.log(`turn ${d.turn()} ${d.turn()}`);
  try { console.log(`reset ${d.reset().at}`); } catch (e) { console.log(`reset threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
  try { console.log(`twice ${d.twice(4)}`); } catch (e) { console.log(`twice threw ${e instanceof TypeError ? "TypeError" : "other"}`); }
  console.log(`unit ${String(d.unit)}`);
}
