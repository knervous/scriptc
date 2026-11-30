// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// The page redefines, deletes and lists configurable defined properties of JavaScript class instances, and compiled reads at warm sites follow.
import { run } from "./js-class-defined-config-page-helper.js";
const h: any = globalThis;
console.log(run({
  keys: (o: unknown) => h.auditKeys(o), mutate: (o: unknown) => h.auditMutate(o), deleteKey: (o: unknown, k: string) => h.auditDeleteKey(o, k),
  define: (o: unknown, k: string, v: unknown, w?: boolean) => h.auditDefineKey(o, k, v, w), reflectDefine: (o: unknown, k: string, v: unknown) => h.auditReflectDefineKey(o, k, v),
}));
