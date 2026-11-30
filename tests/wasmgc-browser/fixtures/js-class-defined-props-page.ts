// @native-only: engine dyn cannot add an own property to a compiled class instance (`Object.defineProperty(this, …)` in its constructor)
// The page reads, writes, deletes and defines properties of JavaScript class instances whose constructor defines properties.
import { run } from "./js-class-defined-props-page-helper.js";
const h: any = globalThis;
console.log(run({ keys: (o: unknown) => h.auditKeys(o), mutate: (o: unknown) => h.auditMutate(o), deleteKey: (o: unknown, k: string) => h.auditDeleteKey(o, k), define: (o: unknown) => h.auditDefine(o) }));
