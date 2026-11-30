// Getter reads of JavaScript class instances whose own keys change between reads (dyn-class-getter-shadow-cache.ts).
class Counter {
  _n = 0;
  _tag;
  constructor(n) { this._n = n; this._tag = "c"; }
  get n() { return this._n; }
  bump(by) { this._n += by; }
}

export function expando(c, k) { c[k] = 1; }
export function dropTag(c) { const k = ["_tag"][0]; delete c[k]; }
export function restoreTag(c) { c._tag = "back"; }

/** Sums the getter over the list, as numbers and as values. */
export function readAll(list) {
  let sum = 0;
  const seen = [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    sum += c.n;
    seen.push(`${typeof c.n}:${String(c.n)}:${Object.prototype.hasOwnProperty.call(c, "n")}:${Object.keys(c).join("/")}`);
  }
  return `${sum} ${seen.join(" ")}`;
}

export function makeAll(n) { const out = []; for (let i = 0; i < n; i++) out.push(new Counter(i)); return out; }
export function bump(c, by) { c.bump(by); }
