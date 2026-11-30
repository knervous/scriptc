// Untyped reads of geometry and layout member names, on page objects and on compiled objects with the same names.
export function read(g) {
  const p = g.m.multiply(g.m);
  return [g.m.a, g.m.b, g.m.c, g.m.d, g.m.e, g.m.f, g.m.is2D, p.a, p.d, p.e, p.is2D, g.el.offsetWidth, g.el.offsetWidth, g.el.offsetHeight,
    g.el.clientWidth, g.el.clientHeight, g.el.x, g.el.width, g.el.height, g.style.getPropertyValue("transform"), g.style.getPropertyPriority("x"), g.reads()];
}
export function missing(g) { try { return g.plain.multiply(g.m); } catch (e) { return e instanceof TypeError; } }
export function compiled() {
  const m = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, is2D: false, multiply(o) { return { a: this.a + o.a }; }, getPropertyValue: (k) => "own " + k };
  return [m.a + m.b + m.c + m.d + m.e + m.f, m.is2D, m.multiply(m).a, m.getPropertyValue("x"), m.offsetWidth, m.x];
}
