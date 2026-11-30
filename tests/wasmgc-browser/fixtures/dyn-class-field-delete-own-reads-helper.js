class Cell {
  top;
  bottom;
  constructor(t, b) { this.top = t; this.bottom = b; }
  height() { return this.top; }
  sum() { return this.top + this.bottom; }
  same(v) { return this.top === v; }
  place(t, b) { this.top = t; this.bottom = b; return this; }
}
class Tall extends Cell {
  extra;
  constructor(t, b, e) { super(t, b); this.extra = e; }
  span() { return `${this.top}:${this.bottom}:${this.extra}`; }
}
const names = ["top", "bottom", "extra"];
export function run(out) {
  const c = new Cell(4, 5);
  delete c[names[0]];
  out(`${String(c.top)} ${String(c.height())} ${c.sum()} ${c.same(undefined)} ${c.same(4)} ${Object.keys(c)} ${"top" in c}`);
  c.place(1.5, 2);
  out(`${c.height()} ${c.sum()} ${Object.keys(c)} ${JSON.stringify(c)}`);
  delete c[names[1]];
  c[names[0]] = "up";
  out(`${c.sum()} ${c.height()} ${Object.keys(c)}`);
  c[names[1]] = 7;
  out(`${c.sum()} ${Object.keys(c)} ${JSON.stringify(c)}`);
  const t = new Tall(1, 2, 3);
  delete t[names[2]];
  delete t[names[0]];
  out(`${t.span()} ${t.sum()} ${Object.keys(t)}`);
  t.place(8, 9);
  out(`${t.span()} ${t.sum()} ${Object.keys(t)}`);
  const missing = ["nothing"][0];
  delete t[missing];
  out(`${t.span()} ${Object.keys(t)}`);
}
