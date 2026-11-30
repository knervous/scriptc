export class Knob {
  _pos;
  _limit;
  constructor(pos, limit) { this._pos = pos; this._limit = limit; }
  get pos() { return this._pos; }
  get limit() { return this._limit; }
  move(pos, limit) { this._pos = pos; this._limit = limit; return this; }
  sum() { return this.pos + this.limit; }
  near(v) { return this.pos === v; }
  far(v) { return this.limit !== v; }
  scaled() { return Math.max(this.pos * 3, this.limit - 1); }
}
const show = (v) => typeof v === "string" ? JSON.stringify(v) : Object.is(v, -0) ? "-0" : String(v);
function readAll(k, v) {
  let s;
  try { s = show(k.sum()); } catch (e) { s = e.constructor.name; }
  return `${s} ${k.near(v)} ${k.far(v)} ${show(k.scaled())}`;
}
export function run(out) {
  const k = new Knob(0, 0);
  for (const [p, l] of [[2, 3], [-0, 0], [NaN, Infinity]]) { k.move(p, l); out(readAll(k, p)); }
  let calls = 0;
  const odd = { valueOf() { calls++; return 7; } };
  for (const v of ["5", "x", undefined, null, odd]) {
    const j = new Knob(0, 0);
    j.move(1.5, 2.5);
    j._pos = v;
    out(`${readAll(j, v)} ${calls}`);
  }
  const tagged = new Knob(0, 0);
  tagged.move(1, 2);
  tagged.label = "t";
  out(`${readAll(tagged, 1)} ${Object.keys(tagged)}`);
  tagged.move(3, "4");
  out(`${readAll(tagged, 3)} ${JSON.stringify(tagged)}`);
  const plain = new Knob(0, 0);
  plain.move(6, 7);
  out(readAll(plain, 6));
}
