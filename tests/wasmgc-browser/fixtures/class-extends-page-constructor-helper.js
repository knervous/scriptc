// A class whose base is a value chosen at run time, the page's Object (zod v4 builds every schema class this way:
// `class Definition extends (params?.Parent ?? Object) {}`): constructing one, reading and writing its properties.
function make(P) { const Parent = P ?? Object; class D extends Parent {} return D; }
export function run() {
  const D = make(undefined);
  const d = new D();
  d.y = 2;
  return [typeof d, d instanceof D, d instanceof Object, d.y, Object.getPrototypeOf(D.prototype) === Object.prototype].join(" ");
}
