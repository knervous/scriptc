// cloneNode() and cloneNode(deep) called by name on page values (DOM_DIRECT: js.dom.cloneNode.0 and .1): a clone with
// and without its children, an own property, a receiver without the method (proxies are js-page-dom-direct's), and a compiled
// receiver, which keeps the compiled call; from typed code and from untyped code. The page values are the prelude's auditClone.
// @hits(native,native-any): ^\$dyn\.invoke\.cloneNode\.1$
// @hits(native,native-any): ^\$dyn\.invoke\.cloneNode\.0$
import { untyped } from "./js-page-dom-clone-node-helper.js";

const page: any = (globalThis as any).auditClone();
const describe = (n: any): string => page.describe(n);
const t: any = page.tree;
console.log(describe(t.cloneNode(true)));
console.log(describe(t.cloneNode(false)));
console.log(describe(t.cloneNode()));
const kept: any = t.cloneNode(true);
console.log(kept === t, describe(t));
const o: any = page.own;
console.log(JSON.stringify(o.cloneNode(1)), JSON.stringify(o.cloneNode()));
const m: any = page.missing;
try {
  m.cloneNode(true);
  console.log("no error");
} catch (e) {
  console.log((e as Error).name);
}

class Compiled {
  readonly n: number;
  constructor(n: number) {
    this.n = n;
  }
  cloneNode(deep?: boolean): Compiled {
    return new Compiled(deep === true ? this.n * 2 : this.n + 1);
  }
}
const c = new Compiled(5);
console.log(c.cloneNode(true).n, c.cloneNode().n);
const anyC: any = c;
console.log(anyC.cloneNode(true).n, anyC.cloneNode(false).n);
console.log(untyped(page));
