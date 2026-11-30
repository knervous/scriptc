export class Span {
  lo;
  hi;
  constructor(lo, hi) { this.lo = lo; this.hi = hi; }
  place(lo, hi) { this.lo = lo; this.hi = hi; return this; }
  get width() { return this.hi - this.lo; }
}
export class Slab extends Span {
  depth;
  constructor(lo, hi, depth) { super(lo, hi); this.depth = depth; }
  lift(d) { this.depth = d; this.lo = this.lo + d; return this; }
}
export function reflect(s, t, out) {
  out(`${Object.keys(s)} ${JSON.stringify(Object.entries(s))} ${JSON.stringify(s)} ${s.width}`);
  out(`${Object.keys(t)} ${JSON.stringify(t)} ${t.width} ${t instanceof Span} ${t instanceof Slab}`);
  const seen = [];
  for (const k in t) seen.push(`${k}:${t[k]}`);
  out(seen.join(" "));
  out(`${s.hasOwnProperty("lo")} ${Object.prototype.hasOwnProperty.call(t, "depth")} ${"width" in s} ${s.hasOwnProperty("width")}`);
  out(JSON.stringify(Object.getOwnPropertyDescriptor(t, "lo")));
  out(JSON.stringify(Object.getOwnPropertyDescriptor(t, "depth")));
  const copy = { ...t };
  const assigned = Object.assign({}, s);
  out(`${JSON.stringify(copy)} ${JSON.stringify(assigned)}`);
  Object.assign(s, { lo: 10, hi: "20" });
  out(`${s.lo} ${typeof s.hi} ${JSON.stringify(s)} ${s.width}`);
  s.place(5, 9);
  out(`${s.lo} ${s.width} ${Object.keys(s)}`);
  const key = ["hi"][0];
  t.place(1, 2);
  delete t[key];
  out(`${Object.keys(t)} ${String(t.hi)} ${"hi" in t} ${JSON.stringify(t)}`);
  t.place(6, 7);
  out(`${Object.keys(t)} ${t.hi} ${JSON.stringify(t)} ${t.width}`);
  t.lift(1);
  out(`${t.width} ${s.width} ${t.lo}`);
  const many = [];
  for (let i = 0; i < 3; i++) many.push(new Slab(0, 0, 0).place(i, i * i).lift(i / 2));
  out(many.map((m) => JSON.stringify(m)).join(" "));
}
