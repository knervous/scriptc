// esbuild's decorator helper: a literal with holes, then the value in its last slot.
var __create = Object.create;
export var decoratorStart = (base) => {
  var meta;
  return [, , , __create((meta = base == null ? void 0 : base.metadata) != null ? meta : null)];
};
export function describe(a) {
  let visited = 0;
  a.forEach(() => visited++);
  return [a.length, 0 in a, 1 in a, a[1] === undefined, Object.keys(a).join("|"), visited, JSON.stringify(a.slice(0, 3))].join(" ");
}
export function fromNullBase() {
  const started = decoratorStart(null);
  return describe(started) + " " + (Object.getPrototypeOf(started[3]) === null);
}
export function trailing() {
  const a = [1, ,];
  const b = [, "x"];
  const c = [,];
  return [a.length, b.length, c.length, 1 in a, 0 in b, 1 in b, 0 in c].join(" ");
}
