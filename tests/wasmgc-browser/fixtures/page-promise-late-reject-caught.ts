// A page promise that rejects later (in a page timer, with a page Error), adopted by the compiled Promise.resolve and
// handled with .catch: nothing is reported uncaught, as in JavaScript. A handler returning undefined, a handler reading
// the reason, the page's own catch, and an adoption whose rejection came before the handler was attached.
const g: any = globalThis;
function later(ms: number, message: string): any {
  return new g.Promise((_resolve: any, reject: any) => { g.setTimeout(() => reject(new g.Error(message)), ms); });
}
const page: any = { animate: (ms: number) => later(ms, "interrupted") };
let controller: any = page;
function swing(): void {
  const c = controller;
  // (Each timer is set after the ones that are due before it: the first call of this function can take longer than the delays differ.)
  const early = g.Promise.reject(new g.Error("early"));
  setTimeout(() => { void Promise.resolve(early).catch(() => { console.log("early caught"); }); }, 0);
  early.catch(() => undefined);
  void Promise.resolve(c.animate(5)).catch(() => undefined);
  Promise.resolve(c.animate(6)).catch((e: any) => { console.log("caught", e.message); });
  c.animate(7).catch(() => { console.log("page catch"); });
  setTimeout(() => { controller = null; console.log("done", controller === null); }, 40);
}
setTimeout(swing, 1);
