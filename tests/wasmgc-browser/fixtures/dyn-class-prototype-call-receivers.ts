// @native-only: the engine lane loses class prototype data (dyn-class-prototype-data-engine)
// Untyped method calls of names no class declares, while a class has prototype data, over receivers of every kind.
import { run } from "./dyn-class-prototype-call-receivers-helper.js";
const page = globalThis as unknown as { auditMake2: () => object; auditMakeArray: () => object };
console.log(run(page.auditMake2, page.auditMakeArray));
