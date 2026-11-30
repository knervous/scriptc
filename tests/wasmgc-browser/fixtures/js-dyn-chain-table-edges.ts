// @native-only: the page facade and page objects as prototypes are the native host's
// Inherited reads at warm sites through dictionary-mode receivers, page objects and Proxies as prototypes, facade writes onto a prototype, and a receiver-reading getter.
import { run } from "./js-dyn-chain-table-edges-helper.js";
const h: any = globalThis;
console.log(run({ make: () => h.auditMake2(), touch: (o: unknown) => h.auditTouch(o), mutate: (o: unknown) => h.auditMutate(o), define: (o: unknown) => h.auditDefine(o) }));
