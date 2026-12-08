// lodash reads its collections off the global object: with an untyped `instanceof` in the program, `new Set` made a plain object.
function run(context: any): void {
  var S = context.Set, M = context.Map, W = context.WeakMap, WS = context.WeakSet, k: any = {}, w = new W, s = new WS([k]), a = new S([1, 2]);
  w.set(k, 5);
  console.log(a.size, a instanceof S, a instanceof M, new M([[1, 2]]).get(1), new M() instanceof M);
  console.log(w instanceof W, w.get(k), s.has(k), s instanceof WS, w instanceof WS);
}
run(globalThis);
