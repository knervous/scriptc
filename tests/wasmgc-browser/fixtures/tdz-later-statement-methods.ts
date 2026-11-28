// A method of a class declared further down cannot run before that declaration: no instance exists yet. A call through
// an untyped receiver at module initialization names every method of that name, but only the ones whose class already
// exists can run, so the classes a later class's method names are not used early.
class Point {
  x = 1;
  copy(): Point { const p = new Point(); p.x = this.x + 1; return p; }
}
function duplicate(v: any): any { return v.copy(); }
const first = duplicate(new Point());
console.log(first.x);
const table = { copy(): string { return "table"; } };
console.log(duplicate(table));
class Shape {
  corner = new Vertex();
  copy(): Shape { const s = new Shape(); s.corner = this.corner.copy(); return s; }
}
class Vertex {
  y = 2;
  copy(): Vertex { const v = new Vertex(); v.y = this.y * 10; return v; }
}
console.log(duplicate(new Shape()).corner.y);
