// Arrays made from literals of numbers stored through an untyped holder, used through every kind of array
// operation from untyped code.
const show = (a) => `[${Array.from(a, (v) => Object.is(v, -0) ? "-0" : `${v}`).join(",")}] len=${a.length}`;
/** @param {Array<number>} e */
function past(e) { return e[9]; }
function put(o, k, v) { o[k] = v; }
function make(h) {
  h.a = [1, 0, -0, NaN, 2.5]; h.b = [3, 1, 2]; h.c = [5, 4, 3, 2, 1]; h.d = [1, 2, 3]; h.e = [1, 2, 3]; h.f = [1, 2, 3];
  h.h = [1, 2, 3, 4]; h.t = [1.5, 2.5, 3.5, 4.5]; h.fr = [1, 2, 3]; h.s = [1, 2, 3]; h.u = [1, 2, 3];
  h.w = [1, 2]; h.m = [3, 9, 4, 6]; h.n = [2, 3, 4, 5];
  return h;
}
export function run() {
  const h = make(JSON.parse("{}")), out = [];
  const a = h.a;
  out.push(show(a), `${a[0]} ${a[2]} ${a[3]} ${a[5]} ${a["1"]} ${a.at(-1)} ${1 in a} ${5 in a} ${a.indexOf(0)} ${a.includes(NaN)}`);
  a[1] = 7; a[5] = 8; a[2] = a[0] * 3;
  out.push(show(a));
  a[7] = 9;
  out.push(show(a), `${6 in a} ${a[6]}`);
  const b = h.b;
  b.push(4); out.push(show(b), `${b.pop()} ${show(b)}`);
  const c = h.c;
  c.sort((x, y) => x - y); out.push(show(c), show(c.map((x) => x * 2)), c.join("-"), show(c.slice(1, 3)), show(c.concat([6])));
  const d = h.d;
  put(d, 1, "two"); out.push(show(d), typeof d[1]);
  const e = h.e;
  put(e, 0, undefined); out.push(show(e), `${0 in e} ${e[0] === undefined}`);
  const f = h.f;
  f.length = 1; out.push(show(f)); f.length = 3; out.push(show(f), `${1 in f}`);
  const hh = h.h;
  let sum = 0; for (const v of hh) sum += v; for (const k in hh) sum += Number(k);
  out.push(`${sum} ${Object.keys(hh).join(",")} ${JSON.stringify(hh)} ${hh.reduce((x, y) => Math.max(x, y), -Infinity)} ${[...hh, 5].length}`);
  const [p, q, ...r] = hh; out.push(`${p} ${q} ${r.join(",")}`);
  const t = new Float32Array(4); t.set(h.t); out.push(show(t), show(new Float64Array(h.t)), show(Float32Array.from(h.t)));
  const fr = Object.freeze(h.fr);
  try { put(fr, 0, 9); } catch (err) { out.push(err.name); }
  out.push(show(fr), `${Object.isFrozen(fr)}`);
  const s = h.s; s.splice(1, 1, 10, 11); out.push(show(s));
  const u = h.u; u.reverse(); u.fill(0, 1); out.push(show(u));
  const w = h.w; w[0] = past(w); out.push(show(w), `${0 in w} ${typeof w[0]}`);
  const m = h.m, n = h.n;
  for (let i = 0; i < 4; i++) m[i] = m[i] + n[i] * 2;
  m[4] = m[0] / 2;
  out.push(show(m), `${Array.isArray(m)} ${m.toString()} ${String(m)} ${m} ${"" + m} ${[h.n, m].join("|")}`);
  return out.join("\n");
}
export function crossing() { const o = JSON.parse("{}"); o.x = [1.5, -0, 3]; return o.x; }
export function removed() { const o = JSON.parse("{}"); o.g = [4, 5, 6]; const g = o.g; delete g[1]; return `${show(g)} ${1 in g} ${g[1]}`; }
