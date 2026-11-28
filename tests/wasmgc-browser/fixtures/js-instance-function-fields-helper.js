// A class whose constructor assigns its API as function properties (closures over constructor locals), calling them
// through `this` and from outside.
export class Surface {
  constructor(width) {
    this.width = width;
    this.label = "surface";
    const viewport = [0, 0, 0, 0];
    this.setViewport = function (x, y, w, h) { viewport[0] = x; viewport[1] = y; viewport[2] = w; viewport[3] = h; };
    this.setSize = function (w, h) { this.width = w; this.setViewport(0, 0, w, h); return viewport.join(","); };
    this.getViewport = () => viewport.slice();
  }
  resize(n) { return this.setSize(n, n / 2); }
}
export function run() {
  const s = new Surface(4);
  const out = [s.setSize(8, 6), s.resize(10), s.width, s.getViewport().join("/")];
  try { s.label(); } catch (e) { out.push(`${e.constructor.name}: ${e.message}`); }
  return out.join(" ");
}
