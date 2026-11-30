// Untyped: object rest over values of every kind, each through an untyped parameter: null and undefined (TypeError),
// primitives, a class instance, an array, and a page object (a Date given own members).
function restOf(v) { const { ...r } = v; return r; }
function restWithoutOne(v) { const { 1: dropped, ...r } = v; return r; }
function restWithoutX(v) { const { x, ...r } = v; return [x, r]; }
function restWithoutZero(v) { const { 0: head, ...r } = v; return [head, r]; }
function restWithoutV(v) { const { v: picked, ...r } = v; return [picked, r]; }
class Point { constructor() { this.x = 1; this.y = 2; } get z() { return 3; } m() { return 0; } }
export function probe() {
  const out = [];
  const sources = [null, undefined];
  for (let i = 0; i < sources.length; i++) {
    try { out.push("no error " + JSON.stringify(restOf(sources[i]))); } catch (e) { out.push(String(sources[i]) + " " + (e instanceof TypeError ? "TypeError" : "other")); }
  }
  // A string spreads its indices; a number and a boolean have no own keys.
  out.push("string " + JSON.stringify(restOf("abc")) + " " + JSON.stringify(restWithoutOne("abc")) + " number " + JSON.stringify(restOf(42)) + " boolean " + JSON.stringify(restOf(true)));
  const withoutX = restWithoutX(new Point()), x = withoutX[0], pr = withoutX[1];
  out.push("class " + x + " " + JSON.stringify(pr) + " plain " + (Object.getPrototypeOf(pr) === Object.prototype) + " no method " + ("m" in pr));
  const withoutZero = restWithoutZero([10, 20, 30]), head = withoutZero[0], ar = withoutZero[1];
  out.push("array " + head + " " + JSON.stringify(ar) + " length " + ("length" in ar) + " array " + Array.isArray(ar));
  const withoutV = restWithoutV(Object.assign(structuredClone({}), { u: 1, v: 2, w: 3 })), v = withoutV[0], por = withoutV[1];
  out.push("cloned " + v + " " + JSON.stringify(por) + " plain " + (Object.getPrototypeOf(por) === Object.prototype));
  return out;
}
