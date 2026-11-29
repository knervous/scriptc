// A function's own `const` bound to a JavaScript class construction (dyn-class-typed-locals.ts).
class Abacus {
  beads = 0;
  slide(n) { this.beads += n; return this; }
  get doubled() { return this.beads * 2; }
}

export function ownUses() {
  const t = new Abacus();
  t.slide(2).slide(3);
  const copy = { ...t };
  const pair = [t, t];
  return [t.beads, t.doubled, JSON.stringify(copy), Object.keys(t).join(","), JSON.stringify(t), pair[0] === t, t instanceof Abacus, typeof t].join(" ");
}

export function capturedLocal() {
  const t = new Abacus();
  const step = () => t.slide(1);
  step(); step();
  return t.beads;
}

export function addedMembers() {
  const t = new Abacus();
  t.extra = 5;
  t.slide = function (n) { this.beads -= n; return this; };
  t.slide(4);
  return [t.extra, "extra" in t, Object.keys(t).join(","), t.beads].join(" ");
}

export function handedOn() {
  const t = new Abacus();
  const read = (x) => x.doubled + x.beads;
  t.slide(5);
  return [read(t), String(t.beads), `${t.doubled}`].join(" ");
}

export function unmappedMember() {
  class Shelf { items = []; put(x) { this.items.push(x); return this.items.length; } }
  const s = new Shelf();
  s.put("a"); s.put(1);
  return [s.put(null), s.items.length, JSON.stringify(s)].join(" ");
}
