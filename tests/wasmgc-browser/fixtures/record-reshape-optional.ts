// @native-only: the engine model has no delete on an untyped value
// A record with optional fields that were never set, after the page or untyped code has given it, taken from it or redefined a property:
// the unset ones are no keys, on either side.
interface R { x: number; name: string; tag?: string; n?: number; inner?: { z: number } }
const page: any = globalThis, js = (text: string): any => page.eval(text);
const show = (o: any, k: string): void => {
  let walked = "";
  for (const key in o) walked += key + ";";
  console.log(k, Object.keys(o).join(), walked, "tag" in o, Object.hasOwn(o, "tag"), o.tag, JSON.stringify(o), JSON.stringify({ ...o }));
  console.log(k, js(`Object.keys(__r.${k}).join() + JSON.stringify(__r.${k}) + ('tag' in __r.${k})`));
};
const make = (name: string): R => ({ x: 1, name });
const a = make("a"), b = make("b"), c = make("c"), d = make("d"), e: R = { x: 1, name: "e", tag: "t" }, f = make("f"), g = make("g");
page.__r = { a, b, c, d, e, f, g };
js("__r.a.fresh = 1");
show(a, "a");
js("Object.defineProperty(__r.b, 'x', { get() { return 5; }, enumerable: true, configurable: true })");
show(b, "b");
(c as any).fresh = 2;
show(c, "c");
js("delete __r.d.name");
show(d, "d");
js("delete __r.e.tag");
show(e, "e");
js("__r.f.tag = 'late'; __r.f.more = 1");
show(f, "f");
const loose: any = g, nameKey = ["na", "me"].join("");
delete loose[nameKey];
show(g, "g");
a.n = 3;
a.inner = { z: 1 };
show(a, "a");
console.log(a.n, a.inner.z, b.x, f.tag, js("__r.a.inner.z"));
export {};
