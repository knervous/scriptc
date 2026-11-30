// @native-only: engine dyn cannot add a property to a compiled class instance
// Untyped reads of names a JavaScript class's instances lack, at warm sites, before and after an instance gets the name as an own property and loses it, and page code writes the class's prototype through its facade.
import { run } from "./js-class-absent-chain-cache-own-helper.js";
const h: any = globalThis;
console.log(run({ mutate: (o: unknown) => h.auditMutate(o), define: (o: unknown) => h.auditDefine(o), deleteKey: (o: unknown, k: string) => h.auditDeleteKey(o, k) }));
